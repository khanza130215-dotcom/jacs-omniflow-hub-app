import React, { useMemo, useState, useEffect } from 'react';
import {
  Wrench,
  FileWarning,
  Wallet,
  Plus,
  Pencil,
  Trash2,
  X,
  Fuel,
  Truck,
  CheckCircle2,
  AlertTriangle,
  CalendarClock,
  Send,
  RefreshCw,
  Lock,
  Camera,
  Receipt,
  ZoomIn,
} from 'lucide-react';
import { ArmadaItem, EmployeeItem } from '../../types';
import {
  FINANCE_STORAGE_KEYS,
  FINANCE_STORE_UPDATED_EVENT,
  FLEET_SYNC_STORAGE_KEYS,
  FleetExpenseDocType,
  FleetFinanceStatus,
  ManualApBill,
  getEffectiveFleetBillStatus,
  loadFinanceArray,
  submitFleetExpenseDraftToFinance,
} from '../../services/financeApprovalStore';

export type FleetOperationalStatus = 'Aktif Rute' | 'Standby' | 'Servis';
export type FleetReportType = 'RUTIN' | 'INSIDENTAL';
export type FleetReportCategory = 'Rusak / Mogok' | 'Servis / Oli' | 'BBM / Tol' | 'Lainnya';
export type FleetReporterRole =
  | 'Supir'
  | 'Kanvaser / Supir'
  | 'Kepala Gudang / Admin Armada'
  | 'Mekanik';

export const FLEET_REPORTER_ROLES: FleetReporterRole[] = [
  'Supir',
  'Kanvaser / Supir',
  'Kepala Gudang / Admin Armada',
  'Mekanik',
];

export const FLEET_REPORT_CATEGORIES: FleetReportCategory[] = [
  'Rusak / Mogok',
  'Servis / Oli',
  'BBM / Tol',
  'Lainnya',
];

export function resolveFinancePosForCategory(category?: FleetReportCategory): {
  docType: FleetExpenseDocType;
  code: '6106' | '6102';
  label: string;
} {
  if (!category || category === 'BBM / Tol') {
    return {
      docType: 'BBM_DISTRIBUSI',
      code: '6102',
      label: 'Beban BBM & Distribusi',
    };
  }
  return {
    docType: 'SERVIS',
    code: '6106',
    label: 'Beban Pajak & Perawatan Armada',
  };
}

export interface FleetFixedCostRecord {
  id: string;
  plateNumber: string;
  vehicleLabel: string;
  driverName: string;
  operationalStatus: FleetOperationalStatus;
  reportType?: FleetReportType;
  reportCategory?: FleetReportCategory;
  reporterRole?: FleetReporterRole;
  damagePhotoUrl?: string;
  receiptPhotoUrl?: string;
  notes?: string;
  fixedDriverSalary: number; // Gaji tetap supir / bulan
  annualTaxInsuranceKir: number; // Pajak / STNK / KIR / Asuransi (per tahun -> otomatis / 12)
  monthlyInstallmentDeprec: number; // Cicilan / penyusutan unit / bulan
  monthlyRoutineService: number; // Pengecekan rutin / ganti oli / bulan
  needsService: boolean;
  nextServiceDate: string; // YYYY-MM-DD (optional)
  stnkExpiry: string; // YYYY-MM-DD (optional)
  taxExpiry: string; // YYYY-MM-DD (optional)
  kirExpiry: string; // YYYY-MM-DD (optional)
  insuranceExpiry: string; // YYYY-MM-DD (optional)
  financeStatus?: FleetFinanceStatus;
  financeBillId?: string;
  financeBillNumber?: string;
  financeSubmittedAt?: string;
  financePaidAt?: string;
  financeLastDocType?: FleetExpenseDocType;
  financeLastDueDate?: string;
  awaitingNextDueDate?: boolean;
  updatedAt: string;
}

export interface FleetVariableCostRecord {
  id: string;
  date: string; // YYYY-MM-DD
  plateNumber: string;
  driverName: string;
  reportType?: FleetReportType;
  reportCategory?: FleetReportCategory;
  reporterRole?: FleetReporterRole;
  damagePhotoUrl?: string;
  receiptPhotoUrl?: string;
  triggeredServiceLock?: boolean;
  fuelCost: number; // BBM
  tollCost: number; // Tol
  parkingCost: number; // Parkir
  tripAllowance: number; // Uang jalan per ritase/KM
  repairServiceCost?: number; // Biaya perbaikan / servis / lainnya dari laporan lapangan
  tripCount: number; // Jumlah ritase
  distanceKm: number; // Jarak tempuh (KM)
  notes: string;
  financeStatus?: FleetFinanceStatus;
  financeBillId?: string;
  financeBillNumber?: string;
  financeSubmittedAt?: string;
  financePaidAt?: string;
  createdAt: string;
}

export const FLEET_FIXED_COSTS_KEY = FLEET_SYNC_STORAGE_KEYS.fixedCosts;
export const FLEET_VARIABLE_COSTS_KEY = FLEET_SYNC_STORAGE_KEYS.variableCosts;
export const FLEET_COSTS_UPDATED_EVENT = FLEET_SYNC_STORAGE_KEYS.updatedEvent;

export function normalizePlate(raw: string): string {
  return (raw || '').toUpperCase().replace(/\s+/g, ' ').trim();
}

export function loadFleetFixedCosts(): FleetFixedCostRecord[] {
  try {
    const raw = localStorage.getItem(FLEET_FIXED_COSTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFleetFixedCosts(items: FleetFixedCostRecord[]): void {
  try {
    localStorage.setItem(FLEET_FIXED_COSTS_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(FLEET_COSTS_UPDATED_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function loadFleetVariableCosts(): FleetVariableCostRecord[] {
  try {
    const raw = localStorage.getItem(FLEET_VARIABLE_COSTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveFleetVariableCosts(items: FleetVariableCostRecord[]): void {
  try {
    localStorage.setItem(FLEET_VARIABLE_COSTS_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(FLEET_COSTS_UPDATED_EVENT));
  } catch {
    // ignore storage errors
  }
}

function calcMonthlyFixedCost(rec: FleetFixedCostRecord): number {
  const annualMonthly = (Number(rec.annualTaxInsuranceKir) || 0) / 12;
  return (
    (Number(rec.fixedDriverSalary) || 0) +
    annualMonthly +
    (Number(rec.monthlyInstallmentDeprec) || 0) +
    (Number(rec.monthlyRoutineService) || 0)
  );
}

export function calcVariableTotal(rec: FleetVariableCostRecord): number {
  return (
    (Number(rec.fuelCost) || 0) +
    (Number(rec.tollCost) || 0) +
    (Number(rec.parkingCost) || 0) +
    (Number(rec.tripAllowance) || 0) +
    (Number(rec.repairServiceCost) || 0)
  );
}

function getDaysUntil(dateStr: string): number | null {
  if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return null;
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = dateStr.split('-').map(Number);
  const targetUtc = Date.UTC(y, m - 1, d);
  return Math.round((targetUtc - todayUtc) / (24 * 60 * 60 * 1000));
}

function getCurrentMonthKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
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

function mapArmadaStatusToOperational(status?: ArmadaItem['status']): FleetOperationalStatus {
  if (status === 'Servis') return 'Servis';
  if (status === 'Sedang Jalan' || status === 'Dalam Pengantaran' || status === 'Bongkar Muat') {
    return 'Aktif Rute';
  }
  return 'Standby';
}

function mapOperationalToArmadaStatus(status: FleetOperationalStatus): ArmadaItem['status'] {
  if (status === 'Servis') return 'Servis';
  if (status === 'Aktif Rute') return 'Sedang Jalan';
  return 'Tersedia';
}

const EMPTY_FIXED_FORM: Omit<FleetFixedCostRecord, 'id' | 'updatedAt'> = {
  plateNumber: '',
  vehicleLabel: '',
  driverName: '',
  operationalStatus: 'Standby',
  reportType: 'RUTIN',
  reporterRole: 'Kepala Gudang / Admin Armada',
  fixedDriverSalary: 0,
  annualTaxInsuranceKir: 0,
  monthlyInstallmentDeprec: 0,
  monthlyRoutineService: 0,
  needsService: false,
  nextServiceDate: '',
  stnkExpiry: '',
  taxExpiry: '',
  kirExpiry: '',
  insuranceExpiry: '',
};

const EMPTY_VARIABLE_FORM: Omit<FleetVariableCostRecord, 'id' | 'createdAt'> = {
  date: getTodayIso(),
  plateNumber: '',
  driverName: '',
  reportType: 'RUTIN',
  reporterRole: 'Supir',
  fuelCost: 0,
  tollCost: 0,
  parkingCost: 0,
  tripAllowance: 0,
  tripCount: 1,
  distanceKm: 0,
  notes: '',
};

export interface FleetMaintenanceCostPanelProps {
  armadaList: ArmadaItem[];
  employees: EmployeeItem[];
  onUpdateArmada?: (updated: ArmadaItem) => void;
  onShowToast?: (message: string) => void;
}

export const FleetMaintenanceCostPanel: React.FC<FleetMaintenanceCostPanelProps> = ({
  armadaList,
  employees,
  onUpdateArmada,
  onShowToast,
}) => {
  const [innerTab, setInnerTab] = useState<'fixed' | 'variable'>('fixed');
  const [selectedMonth, setSelectedMonth] = useState<string>(() => getCurrentMonthKey());
  const [fixedCosts, setFixedCosts] = useState<FleetFixedCostRecord[]>(() => loadFleetFixedCosts());
  const [variableCosts, setVariableCosts] = useState<FleetVariableCostRecord[]>(() =>
    loadFleetVariableCosts()
  );
  const [apBills, setApBills] = useState<ManualApBill[]>(() =>
    loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills)
  );

  // Modals
  const [isFixedModalOpen, setIsFixedModalOpen] = useState(false);
  const [editingFixedId, setEditingFixedId] = useState<string | null>(null);
  const [editingRenewalNotice, setEditingRenewalNotice] = useState<string | null>(null);
  const [fixedForm, setFixedForm] = useState<Omit<FleetFixedCostRecord, 'id' | 'updatedAt'>>(
    EMPTY_FIXED_FORM
  );

  const [isVariableModalOpen, setIsVariableModalOpen] = useState(false);
  const [variableForm, setVariableForm] = useState<Omit<FleetVariableCostRecord, 'id' | 'createdAt'>>(
    EMPTY_VARIABLE_FORM
  );
  const [markVarUnitInService, setMarkVarUnitInService] = useState(false);

  const [submitModalRecord, setSubmitModalRecord] = useState<FleetFixedCostRecord | null>(null);
  const [submitDocType, setSubmitDocType] = useState<FleetExpenseDocType>('FIXED_COST');
  const [submitDueDate, setSubmitDueDate] = useState<string>(getTodayIso());
  const [submitAmount, setSubmitAmount] = useState<number>(0);
  const [submitNotes, setSubmitNotes] = useState<string>('');
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string } | null>(null);

  // Keep synced if modified elsewhere in same window (including Finance "Lunas" updates)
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

  // Build unique plate & driver options from armadaList + saved fixed costs
  const plateOptions = useMemo(() => {
    const map = new Map<string, { plate: string; vehicleLabel: string; driverName: string }>();
    armadaList.forEach((a) => {
      const p = normalizePlate(a.plateNumber);
      if (p) {
        map.set(p, {
          plate: p,
          vehicleLabel: a.vehicleType || 'Armada',
          driverName: a.driverName || '',
        });
      }
    });
    fixedCosts.forEach((f) => {
      const p = normalizePlate(f.plateNumber);
      if (p && !map.has(p)) {
        map.set(p, {
          plate: p,
          vehicleLabel: f.vehicleLabel || 'Armada',
          driverName: f.driverName || '',
        });
      }
    });
    return Array.from(map.values());
  }, [armadaList, fixedCosts]);

  const driverNameOptions = useMemo(() => {
    const names = new Set<string>();
    employees.forEach((e) => {
      if (e.name?.trim()) names.add(e.name.trim());
    });
    armadaList.forEach((a) => {
      if (a.driverName?.trim()) names.add(a.driverName.trim());
    });
    fixedCosts.forEach((f) => {
      if (f.driverName?.trim()) names.add(f.driverName.trim());
    });
    return Array.from(names);
  }, [employees, armadaList, fixedCosts]);

  // Variable costs filtered for selected month
  const monthlyVariableCosts = useMemo(() => {
    if (!selectedMonth) return variableCosts;
    return variableCosts.filter((v) => v.date && v.date.startsWith(selectedMonth));
  }, [variableCosts, selectedMonth]);

  // 3 KPI Summary Metrics
  const kpiSummary = useMemo(() => {
    // 1. Armada Perlu Servis / Oli
    const servicePlates = new Set<string>();
    armadaList.forEach((a) => {
      if (a.status === 'Servis') {
        const p = normalizePlate(a.plateNumber || a.id);
        if (p) servicePlates.add(p);
      }
    });
    fixedCosts.forEach((f) => {
      const p = normalizePlate(f.plateNumber);
      const daysToService = getDaysUntil(f.nextServiceDate);
      const isDue = daysToService !== null && daysToService <= 14;
      if (f.operationalStatus === 'Servis' || f.needsService || isDue) {
        servicePlates.add(p);
      }
    });

    // 2. Dokumen Jatuh Tempo (STNK / Pajak / KIR / Asuransi <= 30 hari)
    const dueDocKeys = new Set<string>();
    const checkExpiry = (plate: string, docType: string, dateStr?: string) => {
      if (!dateStr) return;
      const days = getDaysUntil(dateStr);
      if (days !== null && days <= 30) {
        dueDocKeys.add(`${normalizePlate(plate)}::${docType}`);
      }
    };
    armadaList.forEach((a) => {
      checkExpiry(a.plateNumber || a.id, 'STNK', a.stnkExpiry);
      checkExpiry(a.plateNumber || a.id, 'KIR', a.kirExpiry);
    });
    fixedCosts.forEach((f) => {
      checkExpiry(f.plateNumber, 'STNK', f.stnkExpiry);
      checkExpiry(f.plateNumber, 'PAJAK', f.taxExpiry);
      checkExpiry(f.plateNumber, 'KIR', f.kirExpiry);
      checkExpiry(f.plateNumber, 'ASURANSI', f.insuranceExpiry);
    });

    // 3. Total Biaya Armada & Idle Cost Bulan Ini
    let totalFixedMonthly = 0;
    let totalIdleCostMonthly = 0;
    fixedCosts.forEach((f) => {
      const monthly = calcMonthlyFixedCost(f);
      totalFixedMonthly += monthly;
      if (f.operationalStatus === 'Standby' || f.operationalStatus === 'Servis') {
        totalIdleCostMonthly += monthly;
      }
    });

    const totalVariableMonthly = monthlyVariableCosts.reduce(
      (sum, v) => sum + calcVariableTotal(v),
      0
    );

    return {
      needServiceCount: servicePlates.size,
      dueDocumentsCount: dueDocKeys.size,
      totalFixedMonthly,
      totalVariableMonthly,
      totalFleetCostMonthly: totalFixedMonthly + totalVariableMonthly,
      totalIdleCostMonthly,
    };
  }, [armadaList, fixedCosts, monthlyVariableCosts]);

  const openAddFixedModal = () => {
    setEditingFixedId(null);
    const firstArmada = armadaList.find(
      (a) => !fixedCosts.some((f) => normalizePlate(f.plateNumber) === normalizePlate(a.plateNumber))
    );
    setFixedForm({
      ...EMPTY_FIXED_FORM,
      plateNumber: firstArmada ? normalizePlate(firstArmada.plateNumber) : '',
      vehicleLabel: firstArmada?.vehicleType || '',
      driverName: firstArmada?.driverName || '',
      operationalStatus: firstArmada ? mapArmadaStatusToOperational(firstArmada.status) : 'Standby',
      stnkExpiry: firstArmada?.stnkExpiry || '',
      kirExpiry: firstArmada?.kirExpiry || '',
    });
    setIsFixedModalOpen(true);
  };

  const openEditFixedModal = (record: FleetFixedCostRecord, suggestNextDueDate = false) => {
    const eff = getEffectiveFleetBillStatus(record.id, apBills, record.financeStatus);
    if (eff.status === 'DRAFT_FINANCE' && !suggestNextDueDate) {
      onShowToast?.(`🔒 ${record.plateNumber} sedang terkunci (Menunggu Finance).`);
      return;
    }
    setEditingFixedId(record.id);
    let nextStnk = record.stnkExpiry;
    let nextTax = record.taxExpiry;
    let nextKir = record.kirExpiry;
    let nextIns = record.insuranceExpiry;
    let nextSvc = record.nextServiceDate;
    let notice: string | null = null;

    if (suggestNextDueDate && record.financeLastDocType) {
      const addPeriod = (iso: string, months: number): string => {
        const base = iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T00:00:00`) : new Date();
        base.setMonth(base.getMonth() + months);
        return base.toISOString().slice(0, 10);
      };
      const dt = record.financeLastDocType;
      if (dt === 'STNK') {
        nextStnk = addPeriod(record.stnkExpiry || record.financeLastDueDate || '', 12);
        notice = `Pembayaran STNK sudah Lunas. Tanggal jatuh tempo berikutnya disarankan: ${nextStnk}.`;
      } else if (dt === 'PAJAK') {
        nextTax = addPeriod(record.taxExpiry || record.financeLastDueDate || '', 12);
        notice = `Pembayaran Pajak sudah Lunas. Tanggal jatuh tempo berikutnya disarankan: ${nextTax}.`;
      } else if (dt === 'KIR') {
        nextKir = addPeriod(record.kirExpiry || record.financeLastDueDate || '', 6);
        notice = `Pembayaran KIR sudah Lunas. Tanggal jatuh tempo berikutnya disarankan: ${nextKir}.`;
      } else if (dt === 'ASURANSI') {
        nextIns = addPeriod(record.insuranceExpiry || record.financeLastDueDate || '', 12);
        notice = `Pembayaran Asuransi sudah Lunas. Tanggal jatuh tempo berikutnya disarankan: ${nextIns}.`;
      } else if (dt === 'SERVIS') {
        nextSvc = addPeriod(record.nextServiceDate || record.financeLastDueDate || '', 1);
        notice = `Servis/oli sudah Lunas. Jadwal servis berikutnya disarankan: ${nextSvc}.`;
      } else {
        notice = `Tagihan ${record.financeBillNumber || 'armada'} sudah Lunas. Silakan perbarui jadwal jatuh tempo berikutnya jika diperlukan.`;
      }
    }

    setEditingRenewalNotice(notice);
    setFixedForm({
      plateNumber: record.plateNumber,
      vehicleLabel: record.vehicleLabel,
      driverName: record.driverName,
      operationalStatus: record.operationalStatus,
      reportType: record.reportType || 'RUTIN',
      reporterRole: record.reporterRole || 'Kepala Gudang / Admin Armada',
      fixedDriverSalary: record.fixedDriverSalary,
      annualTaxInsuranceKir: record.annualTaxInsuranceKir,
      monthlyInstallmentDeprec: record.monthlyInstallmentDeprec,
      monthlyRoutineService: record.monthlyRoutineService,
      needsService: suggestNextDueDate && record.financeLastDocType === 'SERVIS' ? false : record.needsService,
      nextServiceDate: nextSvc,
      stnkExpiry: nextStnk,
      taxExpiry: nextTax,
      kirExpiry: nextKir,
      insuranceExpiry: nextIns,
    });
    setIsFixedModalOpen(true);
  };

  const syncArmadaStatus = (plate: string, nextStatus: FleetOperationalStatus) => {
    if (!onUpdateArmada) return;
    const norm = normalizePlate(plate);
    const matched = armadaList.find((a) => normalizePlate(a.plateNumber) === norm);
    if (!matched) return;
    const mapped = mapOperationalToArmadaStatus(nextStatus);
    if (matched.status !== mapped) {
      onUpdateArmada({ ...matched, status: mapped });
    }
  };

  const handleSaveFixed = (e: React.FormEvent) => {
    e.preventDefault();
    const plate = normalizePlate(fixedForm.plateNumber);
    if (!plate) {
      onShowToast?.('⚠️ Plat nomor armada wajib diisi.');
      return;
    }

    const existingRec = editingFixedId ? fixedCosts.find((f) => f.id === editingFixedId) : undefined;
    const nowIso = new Date().toISOString();
    const reportType: FleetReportType = fixedForm.reportType === 'INSIDENTAL' ? 'INSIDENTAL' : 'RUTIN';
    const reporterRole: FleetReporterRole = fixedForm.reporterRole || 'Kepala Gudang / Admin Armada';

    const cleanRecord: FleetFixedCostRecord = {
      id: editingFixedId || `FC-${Date.now()}`,
      plateNumber: plate,
      vehicleLabel: fixedForm.vehicleLabel.trim() || 'Armada Distribusi',
      driverName: fixedForm.driverName.trim() || '-',
      operationalStatus: fixedForm.operationalStatus,
      reportType,
      reporterRole,
      fixedDriverSalary: Math.max(0, Number(fixedForm.fixedDriverSalary) || 0),
      annualTaxInsuranceKir: Math.max(0, Number(fixedForm.annualTaxInsuranceKir) || 0),
      monthlyInstallmentDeprec: Math.max(0, Number(fixedForm.monthlyInstallmentDeprec) || 0),
      monthlyRoutineService: Math.max(0, Number(fixedForm.monthlyRoutineService) || 0),
      needsService:
        Boolean(fixedForm.needsService) ||
        fixedForm.operationalStatus === 'Servis' ||
        reportType === 'INSIDENTAL',
      nextServiceDate: fixedForm.nextServiceDate.trim(),
      stnkExpiry: fixedForm.stnkExpiry.trim(),
      taxExpiry: fixedForm.taxExpiry.trim(),
      kirExpiry: fixedForm.kirExpiry.trim(),
      insuranceExpiry: fixedForm.insuranceExpiry.trim(),
      financeStatus: existingRec?.financeStatus,
      financeBillId: existingRec?.financeBillId,
      financeBillNumber: existingRec?.financeBillNumber,
      financeSubmittedAt: existingRec?.financeSubmittedAt,
      financePaidAt: existingRec?.financePaidAt,
      financeLastDocType: existingRec?.financeLastDocType,
      financeLastDueDate: existingRec?.financeLastDueDate,
      awaitingNextDueDate: false,
      updatedAt: nowIso,
    };

    const nextList = editingFixedId
      ? fixedCosts.map((item) => (item.id === editingFixedId ? cleanRecord : item))
      : [
          cleanRecord,
          ...fixedCosts.filter((item) => normalizePlate(item.plateNumber) !== plate),
        ];

    setFixedCosts(nextList);
    saveFleetFixedCosts(nextList);
    syncArmadaStatus(plate, cleanRecord.operationalStatus);
    setEditingRenewalNotice(null);
    setIsFixedModalOpen(false);
    const isEmergencyService =
      cleanRecord.reportType === 'INSIDENTAL' && cleanRecord.operationalStatus === 'Servis';
    onShowToast?.(
      isEmergencyService
        ? `🚨 Laporan Insidental ${plate} → Status Servis / Bengkel aktif & unit otomatis nonaktif di dropdown SO / Surat Jalan.`
        : cleanRecord.operationalStatus === 'Servis'
        ? `🔧 ${plate} ditandai Servis (Tidak Aktif / Bengkel) & otomatis nonaktif di dropdown SO / Surat Jalan.`
        : `✓ Laporan ${cleanRecord.reportType === 'INSIDENTAL' ? 'Insidental' : 'Rutin'} armada ${plate} (${reporterRole}) tersimpan.`
    );
  };

  const handleQuickStatusChange = (record: FleetFixedCostRecord, nextStatus: FleetOperationalStatus) => {
    const eff = getEffectiveFleetBillStatus(record.id, apBills, record.financeStatus);
    if (eff.status === 'DRAFT_FINANCE') {
      onShowToast?.(`🔒 Status biaya ${record.plateNumber} terkunci selama Menunggu Finance.`);
      return;
    }
    const nextList = fixedCosts.map((item) =>
      item.id === record.id
        ? {
            ...item,
            operationalStatus: nextStatus,
            needsService: nextStatus === 'Servis' ? true : item.needsService,
            updatedAt: new Date().toISOString(),
          }
        : item
    );
    setFixedCosts(nextList);
    saveFleetFixedCosts(nextList);
    syncArmadaStatus(record.plateNumber, nextStatus);
    onShowToast?.(
      nextStatus === 'Servis'
        ? `🔧 ${record.plateNumber} diubah ke Servis → Matriks armada otomatis "Tidak Aktif / Bengkel" & nonaktif di SO/SJ.`
        : `✓ Status ${record.plateNumber} diperbarui menjadi ${nextStatus}.`
    );
  };

  const handleDeleteFixed = (record: FleetFixedCostRecord) => {
    const eff = getEffectiveFleetBillStatus(record.id, apBills, record.financeStatus);
    if (eff.status === 'DRAFT_FINANCE' || eff.status === 'LUNAS') {
      onShowToast?.(
        eff.status === 'DRAFT_FINANCE'
          ? `🔒 ${record.plateNumber} tidak dapat dihapus saat Menunggu Finance.`
          : `🔒 ${record.plateNumber} sudah Lunas di Finance dan terkunci untuk audit.`
      );
      return;
    }
    const nextList = fixedCosts.filter((item) => item.id !== record.id);
    setFixedCosts(nextList);
    saveFleetFixedCosts(nextList);
    onShowToast?.(`Data Fixed Cost ${record.plateNumber} dihapus.`);
  };

  const openAddVariableModal = () => {
    const defaultPlate = plateOptions[0]?.plate || '';
    const defaultDriver = plateOptions[0]?.driverName || driverNameOptions[0] || '';
    setMarkVarUnitInService(false);
    setVariableForm({
      ...EMPTY_VARIABLE_FORM,
      date: getTodayIso(),
      plateNumber: defaultPlate,
      driverName: defaultDriver,
    });
    setIsVariableModalOpen(true);
  };

  const handleSaveVariable = (e: React.FormEvent) => {
    e.preventDefault();
    const plate = normalizePlate(variableForm.plateNumber);
    if (!plate) {
      onShowToast?.('⚠️ Pilih atau isi Plat Nomor armada.');
      return;
    }

    const reportType: FleetReportType = variableForm.reportType === 'INSIDENTAL' ? 'INSIDENTAL' : 'RUTIN';
    const reporterRole: FleetReporterRole = variableForm.reporterRole || 'Supir';
    const nowIso = new Date().toISOString();

    const newRecord: FleetVariableCostRecord = {
      id: `VC-${Date.now()}`,
      date: variableForm.date || getTodayIso(),
      plateNumber: plate,
      driverName: variableForm.driverName.trim() || '-',
      reportType,
      reporterRole,
      fuelCost: Math.max(0, Number(variableForm.fuelCost) || 0),
      tollCost: Math.max(0, Number(variableForm.tollCost) || 0),
      parkingCost: Math.max(0, Number(variableForm.parkingCost) || 0),
      tripAllowance: Math.max(0, Number(variableForm.tripAllowance) || 0),
      tripCount: Math.max(0, Number(variableForm.tripCount) || 0),
      distanceKm: Math.max(0, Number(variableForm.distanceKm) || 0),
      notes: variableForm.notes.trim(),
      createdAt: nowIso,
    };

    const nextList = [newRecord, ...variableCosts];
    setVariableCosts(nextList);
    saveFleetVariableCosts(nextList);

    // If Insidental / Darurat and user marks unit as Servis / Bengkel, lock unit immediately across SO/SJ
    const shouldLockUnit = reportType === 'INSIDENTAL' && markVarUnitInService;
    if (shouldLockUnit) {
      const existingFixed = fixedCosts.find((f) => normalizePlate(f.plateNumber) === plate);
      const matchedPlate = plateOptions.find((p) => normalizePlate(p.plate) === plate);
      const nextFixedList = existingFixed
        ? fixedCosts.map((f) =>
            normalizePlate(f.plateNumber) === plate
              ? {
                  ...f,
                  operationalStatus: 'Servis' as FleetOperationalStatus,
                  reportType: 'INSIDENTAL' as FleetReportType,
                  reporterRole,
                  needsService: true,
                  updatedAt: nowIso,
                }
              : f
          )
        : [
            {
              id: `FC-${Date.now()}`,
              plateNumber: plate,
              vehicleLabel: matchedPlate?.vehicleLabel || 'Armada Distribusi',
              driverName: variableForm.driverName.trim() || matchedPlate?.driverName || '-',
              operationalStatus: 'Servis' as FleetOperationalStatus,
              reportType: 'INSIDENTAL' as FleetReportType,
              reporterRole,
              fixedDriverSalary: 0,
              annualTaxInsuranceKir: 0,
              monthlyInstallmentDeprec: 0,
              monthlyRoutineService: 0,
              needsService: true,
              nextServiceDate: getTodayIso(),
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
      syncArmadaStatus(plate, 'Servis');
    }

    setMarkVarUnitInService(false);
    setIsVariableModalOpen(false);
    onShowToast?.(
      shouldLockUnit
        ? `🚨 Laporan Insidental ${plate} (${formatRp(calcVariableTotal(newRecord))}) tercatat → Unit diubah ke Servis / Bengkel & otomatis nonaktif di dropdown SO / Surat Jalan.`
        : `✓ ${reportType === 'INSIDENTAL' ? 'Insidental' : 'Rutin'} Variable Cost ${plate} (${formatRp(calcVariableTotal(newRecord))}) tercatat oleh ${reporterRole}.`
    );
  };

  const handleDeleteVariable = (id: string) => {
    const target = variableCosts.find((item) => item.id === id);
    if (target) {
      const eff = getEffectiveFleetBillStatus(target.id, apBills, target.financeStatus);
      if (eff.status === 'DRAFT_FINANCE' || eff.status === 'LUNAS') {
        onShowToast?.(
          eff.status === 'DRAFT_FINANCE'
            ? '🔒 Klaim sedang Menunggu Finance dan terkunci (read-only).'
            : '🔒 Klaim sudah Lunas di Finance dan terkunci untuk audit.'
        );
        return;
      }
    }
    const nextList = variableCosts.filter((item) => item.id !== id);
    setVariableCosts(nextList);
    saveFleetVariableCosts(nextList);
    onShowToast?.('Catatan Variable Cost dihapus.');
  };

  const resolveDocDateForFixed = (rec: FleetFixedCostRecord, docType: FleetExpenseDocType): string => {
    if (docType === 'STNK') return rec.stnkExpiry || getTodayIso();
    if (docType === 'PAJAK') return rec.taxExpiry || getTodayIso();
    if (docType === 'KIR') return rec.kirExpiry || getTodayIso();
    if (docType === 'ASURANSI') return rec.insuranceExpiry || getTodayIso();
    if (docType === 'SERVIS') return rec.nextServiceDate || getTodayIso();
    return getTodayIso();
  };

  const resolveDefaultAmountForFixed = (rec: FleetFixedCostRecord, docType: FleetExpenseDocType): number => {
    if (docType === 'FIXED_COST') return Math.round(calcMonthlyFixedCost(rec));
    if (docType === 'SERVIS') return Math.round(rec.monthlyRoutineService || 0);
    return Math.round(rec.annualTaxInsuranceKir || 0);
  };

  const openSubmitFixedToFinance = (rec: FleetFixedCostRecord) => {
    const candidates: Array<{ type: FleetExpenseDocType; date: string; days: number }> = [
      { type: 'STNK' as const, date: rec.stnkExpiry },
      { type: 'PAJAK' as const, date: rec.taxExpiry },
      { type: 'KIR' as const, date: rec.kirExpiry },
      { type: 'ASURANSI' as const, date: rec.insuranceExpiry },
      { type: 'SERVIS' as const, date: rec.nextServiceDate },
    ]
      .filter((d) => d.date)
      .map((d) => ({ ...d, days: getDaysUntil(d.date) ?? 9999 }))
      .sort((a, b) => a.days - b.days);

    const bestType: FleetExpenseDocType =
      candidates.length > 0 && candidates[0].days <= 30 ? candidates[0].type : 'FIXED_COST';

    setSubmitModalRecord(rec);
    setSubmitDocType(bestType);
    setSubmitDueDate(resolveDocDateForFixed(rec, bestType));
    setSubmitAmount(resolveDefaultAmountForFixed(rec, bestType));
    setSubmitNotes('');
  };

  const handleConfirmSubmitFixedToFinance = (e: React.FormEvent) => {
    e.preventDefault();
    if (!submitModalRecord) return;
    if (submitAmount <= 0) {
      onShowToast?.('⚠️ Nominal pengajuan ke Finance harus lebih dari Rp 0.');
      return;
    }

    const reportMeta = [
      submitModalRecord.reportType === 'INSIDENTAL' ? '[Insidental / Darurat]' : '[Rutin / Bulanan]',
      submitModalRecord.reporterRole ? `Pelapor: ${submitModalRecord.reporterRole}` : '',
      submitNotes.trim(),
    ]
      .filter(Boolean)
      .join(' · ');

    const result = submitFleetExpenseDraftToFinance({
      sourceType: submitDocType === 'FIXED_COST' ? 'FIXED_COST' : 'DOC_EXPIRY',
      sourceId: submitModalRecord.id,
      plateNumber: submitModalRecord.plateNumber,
      driverName: submitModalRecord.driverName,
      docType: submitDocType,
      dueDate: submitDueDate || getTodayIso(),
      amount: submitAmount,
      notes: reportMeta,
      damagePhotoUrl: submitModalRecord.damagePhotoUrl,
      receiptPhotoUrl: submitModalRecord.receiptPhotoUrl,
    });

    const nextList = fixedCosts.map((f) =>
      f.id === submitModalRecord.id
        ? {
            ...f,
            financeStatus: 'DRAFT_FINANCE' as FleetFinanceStatus,
            financeBillId: result.bill.id,
            financeBillNumber: result.bill.billNumber,
            financeSubmittedAt: new Date().toISOString(),
            financeLastDocType: submitDocType,
            financeLastDueDate: submitDueDate || getTodayIso(),
            awaitingNextDueDate: false,
            updatedAt: new Date().toISOString(),
          }
        : f
    );
    setFixedCosts(nextList);
    saveFleetFixedCosts(nextList);
    setApBills(loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills));
    setSubmitModalRecord(null);

    onShowToast?.(
      result.alreadyExists
        ? `ℹ️ Pengajuan ${result.bill.billNumber} sudah aktif di antrean Finance & Akuntansi.`
        : `✓ Pengajuan ${result.bill.billNumber} masuk antrean Finance (Menunggu Verifikasi Finance → Approval Manager).`
    );
  };

  const handleSubmitVariableToFinance = (rec: FleetVariableCostRecord) => {
    const total = calcVariableTotal(rec);
    if (total <= 0) {
      onShowToast?.('⚠️ Nominal Variable Cost harus lebih dari Rp 0.');
      return;
    }

    const posMeta = resolveFinancePosForCategory(rec.reportCategory);
    const breakdownNote = [
      rec.reportType === 'INSIDENTAL' ? '[Insidental / Darurat]' : '[Rutin / Bulanan]',
      rec.reportCategory ? `Kategori: ${rec.reportCategory}` : '',
      rec.reporterRole ? `Pelapor: ${rec.reporterRole}` : '',
      rec.fuelCost > 0 ? `BBM ${formatRp(rec.fuelCost)}` : '',
      rec.tollCost > 0 ? `Tol ${formatRp(rec.tollCost)}` : '',
      rec.parkingCost > 0 ? `Parkir ${formatRp(rec.parkingCost)}` : '',
      rec.tripAllowance > 0 ? `Uang Jalan ${formatRp(rec.tripAllowance)}` : '',
      rec.repairServiceCost && rec.repairServiceCost > 0
        ? `Perbaikan/Servis ${formatRp(rec.repairServiceCost)}`
        : '',
      rec.tripCount > 0 || rec.distanceKm > 0 ? `${rec.tripCount} rit/${rec.distanceKm} km` : '',
      rec.notes || '',
    ]
      .filter(Boolean)
      .join(', ');

    const result = submitFleetExpenseDraftToFinance({
      sourceType: 'VARIABLE_COST',
      sourceId: rec.id,
      plateNumber: rec.plateNumber,
      driverName: rec.driverName,
      docType: posMeta.docType,
      dueDate: rec.date || getTodayIso(),
      amount: total,
      notes: breakdownNote,
      damagePhotoUrl: rec.damagePhotoUrl,
      receiptPhotoUrl: rec.receiptPhotoUrl,
    });

    const nextList = variableCosts.map((v) =>
      v.id === rec.id
        ? {
            ...v,
            financeStatus: 'DRAFT_FINANCE' as FleetFinanceStatus,
            financeBillId: result.bill.id,
            financeBillNumber: result.bill.billNumber,
            financeSubmittedAt: new Date().toISOString(),
          }
        : v
    );
    setVariableCosts(nextList);
    saveFleetVariableCosts(nextList);
    setApBills(loadFinanceArray<ManualApBill>(FINANCE_STORAGE_KEYS.apBills));

    onShowToast?.(
      result.alreadyExists
        ? `ℹ️ Pengajuan ${result.bill.billNumber} sudah aktif di Finance & Akuntansi.`
        : `✓ Klaim ${result.bill.billNumber} masuk verifikasi Finance (${posMeta.code} ${posMeta.label}) → Approval Manager.`
    );
  };

  const getNearestExpiryBadge = (rec: FleetFixedCostRecord) => {
    const docs = [
      { label: 'STNK', date: rec.stnkExpiry },
      { label: 'Pajak', date: rec.taxExpiry },
      { label: 'KIR', date: rec.kirExpiry },
      { label: 'Asuransi', date: rec.insuranceExpiry },
    ]
      .filter((d) => d.date)
      .map((d) => ({ ...d, days: getDaysUntil(d.date) }))
      .filter((d): d is { label: string; date: string; days: number } => d.days !== null)
      .sort((a, b) => a.days - b.days);

    if (docs.length === 0) return null;
    return docs[0];
  };

  const selectedVarPlateIsInService = useMemo(() => {
    const p = normalizePlate(variableForm.plateNumber);
    if (!p) return false;
    const fc = fixedCosts.find((f) => normalizePlate(f.plateNumber) === p);
    if (fc?.operationalStatus === 'Servis') return true;
    const arm = armadaList.find((a) => normalizePlate(a.plateNumber) === p);
    return arm?.status === 'Servis';
  }, [variableForm.plateNumber, fixedCosts, armadaList]);

  const inputClass =
    'w-full h-9 px-2.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 tabular-nums';

  const fixedFormMonthlyPreview =
    (Number(fixedForm.fixedDriverSalary) || 0) +
    (Number(fixedForm.annualTaxInsuranceKir) || 0) / 12 +
    (Number(fixedForm.monthlyInstallmentDeprec) || 0) +
    (Number(fixedForm.monthlyRoutineService) || 0);

  return (
    <div className="space-y-3">
      {/* 3 Compact KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500 block truncate">
              Armada Perlu Servis / Oli
            </span>
            <span
              className={`text-lg font-black font-mono tabular-nums block leading-tight mt-0.5 ${
                kpiSummary.needServiceCount > 0
                  ? 'text-amber-400 [body.light-theme_&]:text-amber-600'
                  : 'text-emerald-400 [body.light-theme_&]:text-emerald-700'
              }`}
            >
              {kpiSummary.needServiceCount} Unit
            </span>
            <span className="text-[10px] text-slate-500 block truncate">
              {kpiSummary.needServiceCount > 0
                ? 'Status Servis / Jadwal ≤14 hari'
                : 'Semua armada kondisi prima'}
            </span>
          </div>
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              kpiSummary.needServiceCount > 0
                ? 'bg-amber-500/15 border-amber-500/35 text-amber-400 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-200 [body.light-theme_&]:text-amber-700'
                : 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-200 [body.light-theme_&]:text-emerald-700'
            }`}
          >
            <Wrench className="w-4 h-4" />
          </div>
        </div>

        <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500 block truncate">
              Dokumen Jatuh Tempo (H-30)
            </span>
            <span
              className={`text-lg font-black font-mono tabular-nums block leading-tight mt-0.5 ${
                kpiSummary.dueDocumentsCount > 0
                  ? 'text-rose-400 [body.light-theme_&]:text-rose-600'
                  : 'text-cyan-400 [body.light-theme_&]:text-cyan-700'
              }`}
            >
              {kpiSummary.dueDocumentsCount} Dokumen
            </span>
            <span className="text-[10px] text-slate-500 block truncate">
              STNK · Pajak · KIR · Asuransi
            </span>
          </div>
          <div
            className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 ${
              kpiSummary.dueDocumentsCount > 0
                ? 'bg-rose-500/15 border-rose-500/35 text-rose-400 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700'
                : 'bg-cyan-500/15 border-cyan-500/35 text-cyan-400 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:border-cyan-200 [body.light-theme_&]:text-cyan-700'
            }`}
          >
            <FileWarning className="w-4 h-4" />
          </div>
        </div>

        <div className="glass-panel p-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500 block truncate">
              Total Biaya Armada &amp; Idle Cost
            </span>
            <span className="text-lg font-black font-mono tabular-nums text-white [body.light-theme_&]:text-slate-900 block leading-tight mt-0.5 truncate">
              {formatRp(kpiSummary.totalFleetCostMonthly)}
            </span>
            <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-mono tabular-nums block truncate">
              Idle: <strong className="text-amber-400 [body.light-theme_&]:text-amber-700">{formatRp(kpiSummary.totalIdleCostMonthly)}</strong> · Var: {formatRp(kpiSummary.totalVariableMonthly)}
            </span>
          </div>
          <div className="w-9 h-9 rounded-xl border bg-blue-500/15 border-blue-500/35 text-blue-400 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:border-blue-200 [body.light-theme_&]:text-blue-700 flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Main Card with Compact Pillowy Sub-Tabs */}
      <div className="card-lift rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#0f172a]/90 overflow-hidden shadow-sm">
        <div className="p-2.5 sm:px-3.5 bg-slate-50 dark:bg-[#020617]/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 bg-slate-200/80 dark:bg-[#0f172a] p-0.5 rounded-full border border-slate-300/70 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setInnerTab('fixed')}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
                innerTab === 'fixed'
                  ? 'pillow text-white force-text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Truck className={`w-3.5 h-3.5 shrink-0 ${innerTab === 'fixed' ? 'text-white force-text-white' : ''}`} />
              <span className={innerTab === 'fixed' ? 'text-white force-text-white' : ''}>
                Fixed Cost &amp; Status ({fixedCosts.length})
              </span>
            </button>
            <button
              type="button"
              onClick={() => setInnerTab('variable')}
              className={`px-3 py-1.5 rounded-full text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all ${
                innerTab === 'variable'
                  ? 'pillow text-white force-text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Fuel className={`w-3.5 h-3.5 shrink-0 ${innerTab === 'variable' ? 'text-white force-text-white' : ''}`} />
              <span className={innerTab === 'variable' ? 'text-white force-text-white' : ''}>
                Biaya Jalan &amp; Laporan ({monthlyVariableCosts.length})
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {innerTab === 'variable' && (
              <input
                type="month"
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                aria-label="Filter bulan biaya variabel"
                className="h-8 px-2.5 rounded-full bg-white dark:bg-[#0f172a] border border-slate-300 dark:border-slate-700 text-[11px] font-mono text-slate-800 dark:text-slate-200"
              />
            )}
            <button
              type="button"
              onClick={innerTab === 'fixed' ? openAddFixedModal : openAddVariableModal}
              className="h-8 px-3.5 rounded-full pillow text-white force-text-white text-[11px] font-bold flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-all active:scale-95"
            >
              <Plus className="w-3.5 h-3.5 shrink-0 text-white force-text-white" />
              <span className="text-white force-text-white">
                {innerTab === 'fixed' ? 'Tambah Unit' : 'Catat Biaya Jalan'}
              </span>
            </button>
          </div>
        </div>

        {/* Separated Finance Mapping Strip */}
        <div className="px-3.5 py-2 bg-slate-900/50 [body.light-theme_&]:bg-slate-50/70 border-b border-slate-800/80 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold ${
                innerTab === 'fixed'
                  ? 'bg-indigo-500/15 border-indigo-400/40 text-indigo-300 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:border-indigo-300 [body.light-theme_&]:text-indigo-800'
                  : 'bg-slate-800/50 border-slate-700/60 text-slate-400 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 [body.light-theme_&]:text-slate-600'
              }`}
            >
              <span className="font-mono font-black">6106</span>
              <span>Beban Pajak &amp; Perawatan Armada (Fixed/Oli/Pajak)</span>
            </span>
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-semibold ${
                innerTab === 'variable'
                  ? 'bg-cyan-500/15 border-cyan-400/40 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:border-cyan-300 [body.light-theme_&]:text-cyan-800'
                  : 'bg-slate-800/50 border-slate-700/60 text-slate-400 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 [body.light-theme_&]:text-slate-600'
              }`}
            >
              <span className="font-mono font-black">6102</span>
              <span>Beban BBM &amp; Distribusi (Variable/Ritase)</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 [body.light-theme_&]:text-slate-600">
            <Lock className="w-3 h-3 text-amber-400 [body.light-theme_&]:text-amber-600" />
            <span>Alur 1 arah: Pengaju → Finance (Checker) → Manager (Approver)</span>
          </span>
        </div>

        {innerTab === 'fixed' ? (
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto custom-scrollbar">
            {fixedCosts.length === 0 ? (
              <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-800/80 [body.light-theme_&]:bg-slate-100 border border-slate-700 [body.light-theme_&]:border-slate-200 flex items-center justify-center text-cyan-400 [body.light-theme_&]:text-cyan-700">
                  <Truck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800">
                    Belum ada Master Biaya Tetap armada.
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Tambahkan Plat Nomor untuk menghitung biaya tetap harian, idle cost, dan jadwal servis/dokumen.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openAddFixedModal}
                  className="mt-1 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white force-text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Tambah Fixed Cost Pertama</span>
                </button>
              </div>
            ) : (
              <table className="w-full text-left text-xs min-w-[1060px]">
                <thead className="sticky top-0 z-10 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-bold uppercase text-slate-400 [body.light-theme_&]:text-slate-600 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Plat &amp; Unit</th>
                    <th className="py-2 px-3 text-center">Jenis &amp; Pelapor</th>
                    <th className="py-2 px-3 text-center">Status Armada</th>
                    <th className="py-2 px-3 text-right">Gaji Supir</th>
                    <th className="py-2 px-3 text-right">Pajak/KIR/Asr (÷12)</th>
                    <th className="py-2 px-3 text-right">Cicilan/Susut</th>
                    <th className="py-2 px-3 text-right">Servis/Oli</th>
                    <th className="py-2 px-3 text-right">Biaya / Hari</th>
                    <th className="py-2 px-3 text-center">Jatuh Tempo &amp; Finance</th>
                    <th className="py-2 px-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
                  {fixedCosts.map((rec) => {
                    const annualPerMonth = (Number(rec.annualTaxInsuranceKir) || 0) / 12;
                    const monthlyTotal = calcMonthlyFixedCost(rec);
                    const dailyCost = monthlyTotal / 30;
                    const nearestDoc = getNearestExpiryBadge(rec);
                    const isWorkshop = rec.operationalStatus === 'Servis';
                    const isIncidental = rec.reportType === 'INSIDENTAL';
                    const effFin = getEffectiveFleetBillStatus(rec.id, apBills, rec.financeStatus);
                    return (
                      <tr
                        key={rec.id}
                        className="hover:bg-slate-900/50 [body.light-theme_&]:hover:bg-slate-50 transition-colors"
                      >
                        <td className="py-2 px-3 font-sans">
                          <div className="font-bold text-white [body.light-theme_&]:text-slate-900 leading-tight">
                            {rec.plateNumber}
                          </div>
                          <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate max-w-[160px]">
                            {rec.vehicleLabel} · {rec.driverName}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center font-sans whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9.5px] font-bold ${
                              isIncidental
                                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:text-rose-700'
                                : 'bg-blue-500/15 border-blue-500/35 text-cyan-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:border-blue-200 [body.light-theme_&]:text-blue-700'
                            }`}
                            title={isIncidental ? 'Insidental / Darurat' : 'Rutin / Bulanan'}
                          >
                            {isIncidental && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
                            <span>{isIncidental ? 'Insidental / Darurat' : 'Rutin / Bulanan'}</span>
                          </span>
                          <span className="block text-[9px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5 truncate max-w-[140px] mx-auto">
                            {rec.reporterRole || 'Kepala Gudang / Admin Armada'}
                          </span>
                          {(rec.damagePhotoUrl || rec.receiptPhotoUrl) && (
                            <div className="flex items-center justify-center gap-1 mt-1">
                              {rec.damagePhotoUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: rec.damagePhotoUrl!,
                                      title: `Foto Kondisi · ${rec.plateNumber}`,
                                    })
                                  }
                                  className="relative w-7 h-7 rounded-md overflow-hidden border border-rose-500/50 hover:scale-105 transition-transform cursor-pointer"
                                  title="Perbesar Foto Kondisi / Kerusakan"
                                >
                                  <img
                                    src={rec.damagePhotoUrl}
                                    alt={`Foto kondisi ${rec.plateNumber}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              )}
                              {rec.receiptPhotoUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: rec.receiptPhotoUrl!,
                                      title: `Foto Nota / Struk · ${rec.plateNumber}`,
                                    })
                                  }
                                  className="relative w-7 h-7 rounded-md overflow-hidden border border-cyan-500/50 hover:scale-105 transition-transform cursor-pointer"
                                  title="Perbesar Foto Nota / Struk"
                                >
                                  <img
                                    src={rec.receiptPhotoUrl}
                                    alt={`Nota ${rec.plateNumber}`}
                                    className="w-full h-full object-cover"
                                  />
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          <select
                            value={rec.operationalStatus}
                            onChange={(e) =>
                              handleQuickStatusChange(rec, e.target.value as FleetOperationalStatus)
                            }
                            disabled={effFin.status === 'DRAFT_FINANCE'}
                            aria-label={`Status armada ${rec.plateNumber}`}
                            title={
                              effFin.status === 'DRAFT_FINANCE'
                                ? 'Terkunci (Menunggu Finance)'
                                : `Ubah status armada ${rec.plateNumber}`
                            }
                            className={`px-2 py-1 rounded-lg border text-[10.5px] font-bold focus:outline-none ${
                              effFin.status === 'DRAFT_FINANCE'
                                ? 'opacity-70 cursor-not-allowed'
                                : 'cursor-pointer'
                            } ${
                              rec.operationalStatus === 'Aktif Rute'
                                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-300 [body.light-theme_&]:text-emerald-800'
                                : rec.operationalStatus === 'Servis'
                                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:text-rose-800'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 [body.light-theme_&]:text-amber-800'
                            }`}
                          >
                            <option value="Aktif Rute">Aktif Rute</option>
                            <option value="Standby">Standby</option>
                            <option value="Servis">Servis (Bengkel)</option>
                          </select>
                          {isWorkshop && (
                            <span className="block text-[9px] text-rose-400 [body.light-theme_&]:text-rose-700 font-semibold mt-0.5">
                              Tidak Aktif / Bengkel
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-200 [body.light-theme_&]:text-slate-800">
                          {formatRp(rec.fixedDriverSalary)}
                        </td>
                        <td
                          className="py-2 px-3 text-right tabular-nums text-slate-200 [body.light-theme_&]:text-slate-800"
                          title={`Tahunan: ${formatRp(rec.annualTaxInsuranceKir)} ÷ 12 bulan`}
                        >
                          {formatRp(annualPerMonth)}
                          <span className="block text-[9px] text-slate-500">
                            {formatRp(rec.annualTaxInsuranceKir)}/thn
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-200 [body.light-theme_&]:text-slate-800">
                          {formatRp(rec.monthlyInstallmentDeprec)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-200 [body.light-theme_&]:text-slate-800">
                          {formatRp(rec.monthlyRoutineService)}
                          {rec.needsService && (
                            <span className="block text-[9px] font-sans font-bold text-amber-400 [body.light-theme_&]:text-amber-700">
                              Perlu Servis
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          <span className="font-black text-cyan-400 [body.light-theme_&]:text-cyan-700">
                            {formatRp(dailyCost)}
                          </span>
                          <span className="block text-[9px] text-slate-500">
                            {formatRp(monthlyTotal)}/bln
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          <div className="flex flex-col items-center gap-1">
                            {nearestDoc ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-bold whitespace-nowrap ${
                                  nearestDoc.days <= 30
                                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700'
                                    : 'bg-slate-800/80 border-slate-700 text-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200 [body.light-theme_&]:text-slate-700'
                                }`}
                              >
                                <CalendarClock className="w-3 h-3 shrink-0" />
                                <span>
                                  {nearestDoc.label}: {nearestDoc.days < 0 ? 'Lewat' : `H-${nearestDoc.days}`}
                                </span>
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500">-</span>
                            )}
                            {effFin.status === 'DRAFT_FINANCE' && (
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] font-bold whitespace-nowrap ${
                                  effFin.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
                                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 [body.light-theme_&]:text-amber-800'
                                    : effFin.approvalStatus === 'DITOLAK_MANAGER'
                                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:text-rose-800'
                                    : 'bg-sky-500/15 border-sky-500/35 text-sky-300 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:border-sky-300 [body.light-theme_&]:text-sky-800'
                                }`}
                                title={
                                  effFin.bill?.billNumber
                                    ? `Terkunci • ${effFin.bill.billNumber} • ${effFin.stageLabel}`
                                    : effFin.stageLabel
                                }
                              >
                                <Lock className="w-2.5 h-2.5 shrink-0" />
                                <span>{effFin.stageLabel}</span>
                              </span>
                            )}
                            {effFin.status === 'LUNAS' && (
                              <span
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-300 [body.light-theme_&]:text-emerald-800 text-[9px] font-bold whitespace-nowrap"
                                title={effFin.bill?.billNumber || rec.financeBillNumber}
                              >
                                <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                                <span>Disetujui / Lunas</span>
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          <div className="inline-flex items-center gap-1">
                            {effFin.status === 'DRAFT_FINANCE' ? (
                              <span
                                className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 [body.light-theme_&]:text-amber-800 text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap"
                                title="Pengajuan terkunci (read-only) sampai Finance menandai Lunas"
                              >
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>Terkunci</span>
                              </span>
                            ) : effFin.status === 'LUNAS' && rec.awaitingNextDueDate ? (
                              <button
                                type="button"
                                onClick={() => openEditFixedModal(rec, true)}
                                className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white force-text-white text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95"
                                title="Perbarui tanggal jatuh tempo dokumen berikutnya"
                              >
                                <RefreshCw className="w-3 h-3 shrink-0" />
                                <span>Update JT</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => openSubmitFixedToFinance(rec)}
                                className="px-2 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white force-text-white text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95"
                                title="Ajukan ke pos Beban Pajak & Perawatan Armada di Finance"
                              >
                                <Send className="w-3 h-3 shrink-0" />
                                <span>Ajukan</span>
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={effFin.status === 'DRAFT_FINANCE'}
                              onClick={() => openEditFixedModal(rec)}
                              aria-label={`Edit ${rec.plateNumber}`}
                              title={
                                effFin.status === 'DRAFT_FINANCE'
                                  ? 'Terkunci (Menunggu Finance)'
                                  : `Edit ${rec.plateNumber}`
                              }
                              className={`p-1.5 rounded-lg transition-colors ${
                                effFin.status === 'DRAFT_FINANCE'
                                  ? 'text-slate-600 opacity-40 cursor-not-allowed'
                                  : 'text-slate-400 hover:text-cyan-300 hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:hover:text-cyan-700 cursor-pointer'
                              }`}
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={effFin.status === 'DRAFT_FINANCE' || effFin.status === 'LUNAS'}
                              onClick={() => handleDeleteFixed(rec)}
                              aria-label={`Hapus ${rec.plateNumber}`}
                              title={
                                effFin.status === 'DRAFT_FINANCE'
                                  ? 'Terkunci (Menunggu Finance)'
                                  : effFin.status === 'LUNAS'
                                  ? 'Terkunci (Lunas / Audit)'
                                  : `Hapus ${rec.plateNumber}`
                              }
                              className={`p-1.5 rounded-lg transition-colors ${
                                effFin.status === 'DRAFT_FINANCE' || effFin.status === 'LUNAS'
                                  ? 'text-slate-600 opacity-40 cursor-not-allowed'
                                  : 'text-slate-400 hover:text-rose-400 hover:bg-slate-800 [body.light-theme_&]:hover:bg-rose-50 [body.light-theme_&]:hover:text-rose-700 cursor-pointer'
                              }`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto max-h-[360px] overflow-y-auto custom-scrollbar">
            {monthlyVariableCosts.length === 0 ? (
              <div className="py-10 px-4 text-center flex flex-col items-center justify-center gap-2.5">
                <div className="w-10 h-10 rounded-xl bg-slate-800/80 [body.light-theme_&]:bg-slate-100 border border-slate-700 [body.light-theme_&]:border-slate-200 flex items-center justify-center text-cyan-400 [body.light-theme_&]:text-cyan-700">
                  <Fuel className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-800">
                    Belum ada biaya operasional (Variable Cost) di bulan {selectedMonth}.
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Catat BBM, tol, parkir, dan uang jalan per ritase/KM saat armada beroperasi.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={openAddVariableModal}
                  className="mt-1 px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white force-text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer active:scale-95"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Catat Variable Cost Pertama</span>
                </button>
              </div>
            ) : (
              <table className="w-full text-left text-xs min-w-[1040px]">
                <thead className="sticky top-0 z-10 bg-slate-950 [body.light-theme_&]:bg-slate-100 text-[10px] font-bold uppercase text-slate-400 [body.light-theme_&]:text-slate-600 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <tr>
                    <th className="py-2 px-3">Tanggal</th>
                    <th className="py-2 px-3">Plat Nomor</th>
                    <th className="py-2 px-3 text-center">Jenis &amp; Pelapor</th>
                    <th className="py-2 px-3 text-center">Bukti Foto</th>
                    <th className="py-2 px-3">Sales / Supir</th>
                    <th className="py-2 px-3 text-right">BBM</th>
                    <th className="py-2 px-3 text-right">Tol / Parkir / UJ</th>
                    <th className="py-2 px-3 text-right">Servis / Lain</th>
                    <th className="py-2 px-3 text-right">Total</th>
                    <th className="py-2 px-3 text-center">Status &amp; Pos</th>
                    <th className="py-2 px-3 text-center">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 font-mono text-[11px]">
                  {monthlyVariableCosts.map((rec) => {
                    const total = calcVariableTotal(rec);
                    const costPerTrip = rec.tripCount > 0 ? total / rec.tripCount : 0;
                    const costPerKm = rec.distanceKm > 0 ? total / rec.distanceKm : 0;
                    const isIncidental = rec.reportType === 'INSIDENTAL';
                    const posMeta = resolveFinancePosForCategory(rec.reportCategory);
                    const effFin = getEffectiveFleetBillStatus(rec.id, apBills, rec.financeStatus);
                    const otherOps =
                      (Number(rec.tollCost) || 0) +
                      (Number(rec.parkingCost) || 0) +
                      (Number(rec.tripAllowance) || 0);
                    return (
                      <tr
                        key={rec.id}
                        className="hover:bg-slate-900/50 [body.light-theme_&]:hover:bg-slate-50 transition-colors"
                      >
                        <td className="py-2 px-3 text-slate-300 [body.light-theme_&]:text-slate-700 whitespace-nowrap tabular-nums">
                          {rec.date}
                        </td>
                        <td className="py-2 px-3 font-sans font-bold text-white [body.light-theme_&]:text-slate-900 whitespace-nowrap">
                          {rec.plateNumber}
                          {rec.triggeredServiceLock && (
                            <span className="block text-[9px] text-rose-400 [body.light-theme_&]:text-rose-700 font-bold">
                              → Servis / Bengkel
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-center font-sans whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[9.5px] font-bold ${
                              isIncidental
                                ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:text-rose-700'
                                : 'bg-blue-500/15 border-blue-500/35 text-cyan-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:border-blue-200 [body.light-theme_&]:text-blue-700'
                            }`}
                            title={isIncidental ? 'Insidental / Darurat' : 'Rutin / Bulanan'}
                          >
                            {isIncidental && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
                            <span>{isIncidental ? 'Insidental / Darurat' : 'Rutin / Bulanan'}</span>
                          </span>
                          <span className="block text-[9px] font-semibold text-slate-300 [body.light-theme_&]:text-slate-700 mt-0.5">
                            {rec.reportCategory || 'BBM / Tol'}
                          </span>
                          <span className="block text-[9px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate max-w-[140px] mx-auto">
                            {rec.reporterRole || 'Supir'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          {rec.damagePhotoUrl || rec.receiptPhotoUrl ? (
                            <div className="inline-flex items-center gap-1.5">
                              {rec.damagePhotoUrl && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setLightboxImage({
                                      url: rec.damagePhotoUrl!,
                                      title: `Foto Kondisi · ${rec.plateNumber} (${rec.date})`,
                                    })
                                  }
                                  className="group relative w-9 h-9 rounded-lg overflow-hidden border border-rose-500/50 shadow-xs hover:scale-105 transition-transform cursor-pointer"
                                  title="Klik untuk memperbesar Foto Kondisi / Kerusakan"
                                >
                                  <img
                                    src={rec.damagePhotoUrl}
                                    alt={`Foto kondisi ${rec.plateNumber}`}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                    <ZoomIn className="w-3.5 h-3.5 text-white force-text-white" />
                                  </span>
                                  <span className="absolute bottom-0 left-0 right-0 bg-rose-600/85 text-[7.5px] font-bold text-white force-text-white leading-tight py-0.5">
                                    <Camera className="w-2 h-2 inline mr-0.5" />
                                    Foto
                                  </span>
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
                                  className="group relative w-9 h-9 rounded-lg overflow-hidden border border-cyan-500/50 shadow-xs hover:scale-105 transition-transform cursor-pointer"
                                  title="Klik untuk memperbesar Foto Nota / Struk"
                                >
                                  <img
                                    src={rec.receiptPhotoUrl}
                                    alt={`Nota ${rec.plateNumber}`}
                                    className="w-full h-full object-cover"
                                  />
                                  <span className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                    <ZoomIn className="w-3.5 h-3.5 text-white force-text-white" />
                                  </span>
                                  <span className="absolute bottom-0 left-0 right-0 bg-cyan-600/85 text-[7.5px] font-bold text-white force-text-white leading-tight py-0.5">
                                    <Receipt className="w-2 h-2 inline mr-0.5" />
                                    Nota
                                  </span>
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-[10px] text-slate-500">-</span>
                          )}
                        </td>
                        <td className="py-2 px-3 font-sans text-slate-300 [body.light-theme_&]:text-slate-700">
                          <span className="block truncate max-w-[140px]">{rec.driverName}</span>
                          {rec.notes && (
                            <span className="block text-[9.5px] text-slate-500 truncate max-w-[140px]">
                              {rec.notes}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-200 [body.light-theme_&]:text-slate-800">
                          {formatRp(rec.fuelCost)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-200 [body.light-theme_&]:text-slate-800">
                          {formatRp(otherOps)}
                          <span className="block text-[9px] text-slate-500">
                            {rec.tripCount} rit · {rec.distanceKm} km
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums text-slate-200 [body.light-theme_&]:text-slate-800">
                          {formatRp(rec.repairServiceCost || 0)}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums">
                          <span className="font-black text-emerald-400 [body.light-theme_&]:text-emerald-700">
                            {formatRp(total)}
                          </span>
                          <span className="block text-[9px] text-slate-500">
                            {costPerKm > 0
                              ? `${formatRp(costPerKm)}/km`
                              : costPerTrip > 0
                              ? `${formatRp(costPerTrip)}/rit`
                              : '-'}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center font-sans whitespace-nowrap">
                          <span
                            className={`inline-block mb-1 px-1.5 py-0.5 rounded-full text-[8.5px] font-mono font-black border ${
                              posMeta.code === '6106'
                                ? 'bg-indigo-500/15 border-indigo-400/35 text-indigo-300 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:text-indigo-700'
                                : 'bg-cyan-500/15 border-cyan-400/35 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-700'
                            }`}
                          >
                            {posMeta.code}
                          </span>
                          <div>
                            {effFin.status === 'LUNAS' ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-300 [body.light-theme_&]:text-emerald-800 text-[9.5px] font-bold"
                                title={effFin.bill?.billNumber || rec.financeBillNumber}
                              >
                                <CheckCircle2 className="w-3 h-3 shrink-0" />
                                <span>Disetujui / Lunas</span>
                              </span>
                            ) : effFin.status === 'DRAFT_FINANCE' ? (
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[9.5px] font-bold ${
                                  effFin.approvalStatus === 'MENUNGGU_APPROVAL_MANAGER'
                                    ? 'bg-amber-500/15 border-amber-500/35 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 [body.light-theme_&]:text-amber-800'
                                    : effFin.approvalStatus === 'DITOLAK_MANAGER'
                                    ? 'bg-rose-500/15 border-rose-500/35 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:text-rose-800'
                                    : 'bg-sky-500/15 border-sky-500/35 text-sky-300 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:border-sky-300 [body.light-theme_&]:text-sky-800'
                                }`}
                                title={
                                  effFin.bill?.billNumber
                                    ? `Terkunci • ${effFin.bill.billNumber} • ${effFin.stageLabel}`
                                    : effFin.stageLabel
                                }
                              >
                                <Lock className="w-2.5 h-2.5 shrink-0" />
                                <span>{effFin.stageLabel}</span>
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-500 font-semibold">
                                {total > 0 ? 'Belum Diajukan' : 'Tanpa Biaya'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-center font-sans">
                          <div className="inline-flex items-center gap-1">
                            {effFin.status === 'BELUM_DIAJUKAN' ? (
                              <>
                                {total > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleSubmitVariableToFinance(rec)}
                                    className="px-2 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-700 text-white force-text-white text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer active:scale-95"
                                    title={`Ajukan ke pos ${posMeta.code} ${posMeta.label} di Finance`}
                                  >
                                    <Send className="w-3 h-3 shrink-0" />
                                    <span>Ajukan ke Finance</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleDeleteVariable(rec.id)}
                                  aria-label={`Hapus catatan ${rec.plateNumber}`}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 [body.light-theme_&]:hover:bg-rose-50 [body.light-theme_&]:hover:text-rose-700 cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            ) : (
                              <span
                                className={`px-2 py-1 rounded-lg text-[10px] font-bold inline-flex items-center gap-1 whitespace-nowrap border ${
                                  effFin.status === 'LUNAS'
                                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-300 [body.light-theme_&]:text-emerald-800'
                                    : 'bg-amber-500/10 border-amber-500/30 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 [body.light-theme_&]:text-amber-800'
                                }`}
                                title={
                                  effFin.status === 'LUNAS'
                                    ? 'Sudah Disetujui / Lunas (read-only audit)'
                                    : `Terkunci (read-only) — ${effFin.stageLabel}`
                                }
                              >
                                <Lock className="w-3 h-3 shrink-0" />
                                <span>{effFin.status === 'LUNAS' ? 'Terkunci (Lunas)' : 'Read-only'}</span>
                              </span>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        )}
      </div>

      {/* Modal: Master Biaya Tetap / Fixed Cost */}
      {isFixedModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsFixedModalOpen(false);
          }}
        >
          <div className="w-full max-w-xl rounded-2xl border border-slate-700 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-700" />
                <h3 className="text-sm font-bold text-white [body.light-theme_&]:text-slate-900">
                  {editingFixedId ? 'Edit Fixed Cost Armada' : 'Tambah Fixed Cost & Status Armada'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsFixedModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100 [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveFixed} className="p-4 space-y-3 text-xs max-h-[82vh] overflow-y-auto custom-scrollbar">
              {editingRenewalNotice && (
                <div className="flex items-start gap-2 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/35 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 text-[11px] font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{editingRenewalNotice}</span>
                </div>
              )}

              {/* Jenis Laporan & Pelapor / Pemeriksa */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-2.5 rounded-2xl bg-slate-100/80 dark:bg-[#020617]/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Jenis Laporan
                  </label>
                  <div className="flex items-center gap-1 p-0.5 rounded-full bg-slate-200/80 dark:bg-[#0f172a] border border-slate-300/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setFixedForm((prev) => ({ ...prev, reportType: 'RUTIN' }))}
                      className={`flex-1 px-2 py-1.5 rounded-full text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                        (fixedForm.reportType || 'RUTIN') === 'RUTIN'
                          ? 'pillow text-white force-text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span className={(fixedForm.reportType || 'RUTIN') === 'RUTIN' ? 'text-white force-text-white' : ''}>
                        Rutin / Bulanan
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFixedForm((prev) => ({
                          ...prev,
                          reportType: 'INSIDENTAL',
                          needsService: true,
                        }))
                      }
                      className={`flex-1 px-2 py-1.5 rounded-full text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                        fixedForm.reportType === 'INSIDENTAL'
                          ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white force-text-white shadow-[0_6px_14px_-4px_rgba(244,63,94,0.55),inset_0_1px_0_rgba(255,255,255,0.35)]'
                          : 'text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300'
                      }`}
                    >
                      <AlertTriangle
                        className={`w-3 h-3 shrink-0 ${
                          fixedForm.reportType === 'INSIDENTAL' ? 'text-white force-text-white' : ''
                        }`}
                      />
                      <span className={fixedForm.reportType === 'INSIDENTAL' ? 'text-white force-text-white' : ''}>
                        Insidental / Darurat
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Pelapor / Pemeriksa
                  </label>
                  <select
                    value={fixedForm.reporterRole || 'Kepala Gudang / Admin Armada'}
                    onChange={(e) =>
                      setFixedForm((prev) => ({
                        ...prev,
                        reporterRole: e.target.value as FleetReporterRole,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-full bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    {FLEET_REPORTER_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>

                {fixedForm.reportType === 'INSIDENTAL' && (
                  <div className="sm:col-span-2 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {fixedForm.operationalStatus === 'Servis'
                        ? 'Unit akan otomatis dinonaktifkan di dropdown penugasan Sales Order & Surat Jalan.'
                        : 'Ubah Status Armada ke "Servis (Bengkel)" agar unit otomatis dikunci dari penugasan SO / Surat Jalan.'}
                    </span>
                  </div>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Plat Nomor *
                  </label>
                  <input
                    type="text"
                    required
                    list="fleet-plates-list"
                    value={fixedForm.plateNumber}
                    onChange={(e) => {
                      const val = e.target.value;
                      const match = plateOptions.find(
                        (p) => normalizePlate(p.plate) === normalizePlate(val)
                      );
                      setFixedForm((prev) => ({
                        ...prev,
                        plateNumber: val.toUpperCase(),
                        vehicleLabel: prev.vehicleLabel || match?.vehicleLabel || '',
                        driverName: prev.driverName || match?.driverName || '',
                      }));
                    }}
                    placeholder="DD 1234 AB"
                    className={inputClass}
                  />
                  <datalist id="fleet-plates-list">
                    {plateOptions.map((opt) => (
                      <option key={opt.plate} value={opt.plate} />
                    ))}
                  </datalist>
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Jenis Unit / Supir
                  </label>
                  <input
                    type="text"
                    value={fixedForm.vehicleLabel}
                    onChange={(e) => setFixedForm({ ...fixedForm, vehicleLabel: e.target.value })}
                    placeholder="Blind Van / Engkel"
                    className={inputClass}
                  />
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Status Armada
                  </label>
                  <select
                    value={fixedForm.operationalStatus}
                    onChange={(e) =>
                      setFixedForm({
                        ...fixedForm,
                        operationalStatus: e.target.value as FleetOperationalStatus,
                      })
                    }
                    className={inputClass}
                  >
                    <option value="Aktif Rute">Aktif Rute</option>
                    <option value="Standby">Standby (Idle)</option>
                    <option value="Servis">Servis (Bengkel)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Nama Supir / PIC
                  </label>
                  <input
                    type="text"
                    list="fleet-drivers-list"
                    value={fixedForm.driverName}
                    onChange={(e) => setFixedForm({ ...fixedForm, driverName: e.target.value })}
                    placeholder="Nama Supir"
                    className={inputClass}
                  />
                  <datalist id="fleet-drivers-list">
                    {driverNameOptions.map((name) => (
                      <option key={name} value={name} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Jadwal Servis / Ganti Oli Berikutnya
                  </label>
                  <input
                    type="date"
                    value={fixedForm.nextServiceDate}
                    onChange={(e) => setFixedForm({ ...fixedForm, nextServiceDate: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Gaji Tetap Supir / Bln (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fixedForm.fixedDriverSalary}
                    onChange={(e) =>
                      setFixedForm({ ...fixedForm, fixedDriverSalary: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Pajak/STNK/KIR/Asuransi / Thn (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fixedForm.annualTaxInsuranceKir}
                    onChange={(e) =>
                      setFixedForm({
                        ...fixedForm,
                        annualTaxInsuranceKir: Number(e.target.value) || 0,
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Cicilan / Penyusutan / Bln (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fixedForm.monthlyInstallmentDeprec}
                    onChange={(e) =>
                      setFixedForm({
                        ...fixedForm,
                        monthlyInstallmentDeprec: Number(e.target.value) || 0,
                      })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Cek Rutin / Ganti Oli / Bln (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={fixedForm.monthlyRoutineService}
                    onChange={(e) =>
                      setFixedForm({
                        ...fixedForm,
                        monthlyRoutineService: Number(e.target.value) || 0,
                      })
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                    Exp. STNK
                  </label>
                  <input
                    type="date"
                    value={fixedForm.stnkExpiry}
                    onChange={(e) => setFixedForm({ ...fixedForm, stnkExpiry: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                    Exp. Pajak
                  </label>
                  <input
                    type="date"
                    value={fixedForm.taxExpiry}
                    onChange={(e) => setFixedForm({ ...fixedForm, taxExpiry: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                    Exp. KIR
                  </label>
                  <input
                    type="date"
                    value={fixedForm.kirExpiry}
                    onChange={(e) => setFixedForm({ ...fixedForm, kirExpiry: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 mb-1">
                    Exp. Asuransi
                  </label>
                  <input
                    type="date"
                    value={fixedForm.insuranceExpiry}
                    onChange={(e) => setFixedForm({ ...fixedForm, insuranceExpiry: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-[11px] font-semibold text-slate-300 [body.light-theme_&]:text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={fixedForm.needsService || fixedForm.operationalStatus === 'Servis'}
                  disabled={fixedForm.operationalStatus === 'Servis'}
                  onChange={(e) => setFixedForm({ ...fixedForm, needsService: e.target.checked })}
                  className="rounded accent-amber-500"
                />
                <span>Tandai unit perlu pengecekan servis / ganti oli</span>
              </label>

              <div className="p-2.5 rounded-xl bg-slate-950/90 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                <span className="text-slate-400 [body.light-theme_&]:text-slate-600">
                  Total Tetap/Bln: <strong className="text-white [body.light-theme_&]:text-slate-900">{formatRp(fixedFormMonthlyPreview)}</strong>
                </span>
                <span className="text-cyan-400 [body.light-theme_&]:text-cyan-700 font-bold">
                  Biaya Tetap/Hari: {formatRp(fixedFormMonthlyPreview / 30)}
                </span>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsFixedModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-700 [body.light-theme_&]:border-slate-300 text-slate-300 [body.light-theme_&]:text-slate-700 font-bold cursor-pointer hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white force-text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Simpan Fixed Cost</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Catat Variable Cost */}
      {isVariableModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsVariableModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Fuel className="w-4 h-4 text-emerald-400 [body.light-theme_&]:text-emerald-700" />
                <h3 className="text-sm font-bold text-white [body.light-theme_&]:text-slate-900">
                  Catat Variable Cost Operasional
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsVariableModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100 [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveVariable} className="p-4 space-y-2.5 text-xs max-h-[82vh] overflow-y-auto custom-scrollbar">
              {/* Jenis Laporan & Pelapor / Pemeriksa */}
              <div className="space-y-2 p-2.5 rounded-2xl bg-slate-100/80 dark:bg-[#020617]/60 border border-slate-200 dark:border-slate-800">
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Jenis Laporan
                  </label>
                  <div className="flex items-center gap-1 p-0.5 rounded-full bg-slate-200/80 dark:bg-[#0f172a] border border-slate-300/70 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => {
                        setVariableForm((prev) => ({ ...prev, reportType: 'RUTIN' }));
                        setMarkVarUnitInService(false);
                      }}
                      className={`flex-1 px-2 py-1.5 rounded-full text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap ${
                        (variableForm.reportType || 'RUTIN') === 'RUTIN'
                          ? 'pillow text-white force-text-white'
                          : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      <span className={(variableForm.reportType || 'RUTIN') === 'RUTIN' ? 'text-white force-text-white' : ''}>
                        Rutin / Bulanan
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setVariableForm((prev) => ({ ...prev, reportType: 'INSIDENTAL' }))}
                      className={`flex-1 px-2 py-1.5 rounded-full text-[10.5px] font-bold transition-all cursor-pointer whitespace-nowrap flex items-center justify-center gap-1 ${
                        variableForm.reportType === 'INSIDENTAL'
                          ? 'bg-gradient-to-b from-rose-500 to-rose-600 text-white force-text-white shadow-[0_6px_14px_-4px_rgba(244,63,94,0.55),inset_0_1px_0_rgba(255,255,255,0.35)]'
                          : 'text-slate-600 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300'
                      }`}
                    >
                      <AlertTriangle
                        className={`w-3 h-3 shrink-0 ${
                          variableForm.reportType === 'INSIDENTAL' ? 'text-white force-text-white' : ''
                        }`}
                      />
                      <span className={variableForm.reportType === 'INSIDENTAL' ? 'text-white force-text-white' : ''}>
                        Insidental / Darurat
                      </span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 mb-1">
                    Pelapor / Pemeriksa
                  </label>
                  <select
                    value={variableForm.reporterRole || 'Supir'}
                    onChange={(e) =>
                      setVariableForm((prev) => ({
                        ...prev,
                        reporterRole: e.target.value as FleetReporterRole,
                      }))
                    }
                    className="w-full h-9 px-3 rounded-full bg-slate-950 border border-slate-700 text-xs text-white focus:outline-none focus:border-cyan-500 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    {FLEET_REPORTER_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {role}
                      </option>
                    ))}
                  </select>
                </div>

                {variableForm.reportType === 'INSIDENTAL' && (
                  <label className="flex items-start gap-2 p-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-[10.5px] font-semibold text-rose-700 dark:text-rose-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markVarUnitInService}
                      onChange={(e) => setMarkVarUnitInService(e.target.checked)}
                      className="mt-0.5 rounded accent-rose-600"
                    />
                    <span>
                      Ubah status unit ke <strong>Servis / Bengkel</strong> (otomatis nonaktif di dropdown Sales Order &amp; Surat Jalan).
                    </span>
                  </label>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Tanggal *
                  </label>
                  <input
                    type="date"
                    required
                    value={variableForm.date}
                    onChange={(e) => setVariableForm({ ...variableForm, date: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Plat Nomor *
                  </label>
                  <input
                    type="text"
                    required
                    list="fleet-plates-list-var"
                    value={variableForm.plateNumber}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase();
                      const match = plateOptions.find(
                        (p) => normalizePlate(p.plate) === normalizePlate(val)
                      );
                      setVariableForm((prev) => ({
                        ...prev,
                        plateNumber: val,
                        driverName: match?.driverName || prev.driverName,
                      }));
                    }}
                    placeholder="DD 1234 AB"
                    className={inputClass}
                  />
                  <datalist id="fleet-plates-list-var">
                    {plateOptions.map((opt) => (
                      <option key={opt.plate} value={opt.plate} />
                    ))}
                  </datalist>
                </div>
              </div>

              {selectedVarPlateIsInService && (
                <div className="flex items-center gap-2 p-2 rounded-lg bg-amber-500/15 border border-amber-500/35 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 text-[10.5px] font-semibold">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>Unit ini sedang berstatus Servis / Bengkel. Pastikan biaya memang saat beroperasi.</span>
                </div>
              )}

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Nama Sales / Supir *
                </label>
                <input
                  type="text"
                  required
                  list="fleet-drivers-list-var"
                  value={variableForm.driverName}
                  onChange={(e) => setVariableForm({ ...variableForm, driverName: e.target.value })}
                  placeholder="Pilih atau ketik nama supir/sales"
                  className={inputClass}
                />
                <datalist id="fleet-drivers-list-var">
                  {driverNameOptions.map((name) => (
                    <option key={name} value={name} />
                  ))}
                </datalist>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    BBM (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={variableForm.fuelCost}
                    onChange={(e) =>
                      setVariableForm({ ...variableForm, fuelCost: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Tol (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={variableForm.tollCost}
                    onChange={(e) =>
                      setVariableForm({ ...variableForm, tollCost: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Parkir (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={variableForm.parkingCost}
                    onChange={(e) =>
                      setVariableForm({ ...variableForm, parkingCost: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Uang Jalan (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={variableForm.tripAllowance}
                    onChange={(e) =>
                      setVariableForm({
                        ...variableForm,
                        tripAllowance: Number(e.target.value) || 0,
                      })
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Jumlah Ritase
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={variableForm.tripCount}
                    onChange={(e) =>
                      setVariableForm({ ...variableForm, tripCount: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Jarak Tempuh (KM)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={variableForm.distanceKm}
                    onChange={(e) =>
                      setVariableForm({ ...variableForm, distanceKm: Number(e.target.value) || 0 })
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Catatan Rute / Keterangan
                </label>
                <input
                  type="text"
                  value={variableForm.notes}
                  onChange={(e) => setVariableForm({ ...variableForm, notes: e.target.value })}
                  placeholder="Contoh: Rute Makassar Utara"
                  className={inputClass}
                />
              </div>

              <div className="p-2.5 rounded-xl bg-slate-950/90 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span className="text-slate-400 [body.light-theme_&]:text-slate-600">Total Variable Cost:</span>
                <strong className="text-emerald-400 [body.light-theme_&]:text-emerald-700">
                  {formatRp(
                    (Number(variableForm.fuelCost) || 0) +
                      (Number(variableForm.tollCost) || 0) +
                      (Number(variableForm.parkingCost) || 0) +
                      (Number(variableForm.tripAllowance) || 0)
                  )}
                </strong>
              </div>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setIsVariableModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-700 [body.light-theme_&]:border-slate-300 text-slate-300 [body.light-theme_&]:text-slate-700 font-bold cursor-pointer hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white force-text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Simpan Catatan</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Ajukan Beban Armada / Dokumen Jatuh Tempo ke Finance */}
      {submitModalRecord && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 overflow-y-auto"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSubmitModalRecord(null);
          }}
        >
          <div className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-2xl overflow-hidden my-auto">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Send className="w-4 h-4 text-indigo-400 [body.light-theme_&]:text-indigo-700" />
                <h3 className="text-sm font-bold text-white [body.light-theme_&]:text-slate-900">
                  Ajukan ke Finance &amp; Akuntansi
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSubmitModalRecord(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100 [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleConfirmSubmitFixedToFinance} className="p-4 space-y-3 text-xs">
              <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/30 [body.light-theme_&]:bg-indigo-50 [body.light-theme_&]:border-indigo-200 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-indigo-300 [body.light-theme_&]:text-indigo-800">
                  Pos: Beban Pajak &amp; Perawatan Armada (6106)
                </span>
                <span className="font-mono font-black text-white [body.light-theme_&]:text-slate-900">
                  {submitModalRecord.plateNumber}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Jenis Tagihan / Dokumen
                  </label>
                  <select
                    value={submitDocType}
                    onChange={(e) => {
                      const nextType = e.target.value as FleetExpenseDocType;
                      setSubmitDocType(nextType);
                      setSubmitDueDate(resolveDocDateForFixed(submitModalRecord, nextType));
                      setSubmitAmount(resolveDefaultAmountForFixed(submitModalRecord, nextType));
                    }}
                    className={inputClass}
                  >
                    <option value="STNK">Perpanjangan STNK</option>
                    <option value="PAJAK">Pajak Kendaraan</option>
                    <option value="KIR">Uji KIR</option>
                    <option value="ASURANSI">Asuransi Armada</option>
                    <option value="SERVIS">Servis &amp; Ganti Oli</option>
                    <option value="FIXED_COST">Fixed Cost Bulanan</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Tanggal Jatuh Tempo *
                  </label>
                  <input
                    type="date"
                    required
                    value={submitDueDate}
                    onChange={(e) => setSubmitDueDate(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Nominal Draft Beban (Rp) *
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={submitAmount}
                  onChange={(e) => setSubmitAmount(Number(e.target.value) || 0)}
                  className={inputClass}
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                  Catatan / Bengkel / Ref.
                </label>
                <input
                  type="text"
                  value={submitNotes}
                  onChange={(e) => setSubmitNotes(e.target.value)}
                  placeholder="Contoh: Samsat / Bengkel Resmi / Ganti oli 10rb km"
                  className={inputClass}
                />
              </div>

              <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600 leading-relaxed">
                Draft otomatis muncul di <strong>Finance &amp; Akuntansi → Hutang (AP)</strong> dengan referensi plat nomor dan jatuh tempo. Saat Finance menandai <strong>Lunas</strong>, saldo Kas/Bank otomatis terpotong dan status di sini berubah menjadi <strong>Lunas</strong>.
              </p>

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSubmitModalRecord(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-700 [body.light-theme_&]:border-slate-300 text-slate-300 [body.light-theme_&]:text-slate-700 font-bold cursor-pointer hover:bg-slate-800 [body.light-theme_&]:hover:bg-slate-100"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white force-text-white font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Buat Draft di Finance</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Fullscreen Lightbox for Evidence Photos & Receipts */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-3xl w-full bg-slate-900 border border-slate-700 rounded-2xl overflow-hidden shadow-2xl"
          >
            <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
              <span className="text-xs font-bold text-white force-text-white truncate">
                {lightboxImage.title}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="p-1.5 rounded-full bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                aria-label="Tutup preview foto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 flex items-center justify-center bg-black/50 max-h-[78vh] overflow-auto">
              <img
                src={lightboxImage.url}
                alt={lightboxImage.title}
                className="max-h-[72vh] w-auto rounded-xl object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

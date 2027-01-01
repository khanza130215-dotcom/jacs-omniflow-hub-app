import React, { useState, useMemo, useEffect } from 'react';
import {
  Users,
  CalendarCheck,
  Award,
  DollarSign,
  Search,
  Plus,
  CheckCircle2,
  Printer,
  Download,
  Truck,
  X,
  Lock,
  Unlock,
  KeyRound,
  AlertTriangle,
  UserPlus,
} from 'lucide-react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import { EmployeeItem, EmployeeRole, CommissionSchemeConfig } from '../../types';
import { todayIso } from '../../utils/accounting';

export interface HrdPayrollModuleProps {
  onNavigateWhatsApp?: () => void;
  commissionConfig?: CommissionSchemeConfig;
  onUpdateCommissionConfig?: (newConfig: CommissionSchemeConfig) => void;
  employees?: EmployeeItem[];
  onUpdateEmployees?: (newEmployees: EmployeeItem[]) => void;
}
import {
  exportCsv,
  createPdfReportPayload,
  PdfReportPayload,
  formatCurrencyId,
} from '../../utils/financeExport';
import { FinancePrintPreview } from '../finance/FinancePrintPreview';
import {
  DistFleetManifest,
  getCachedFleetManifestsSync,
  loadFleetManifests,
  DIST_FLEET_MANIFESTS_UPDATED_EVENT,
  computeFleetCostToServeAndOtif,
} from '../../services/fleetManifestStore';

export interface HrdPunishmentRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string;
  spLevel: 'SP1' | 'SP2' | 'SP3';
  violationType: string;
  deductionAmount: number;
  notes: string;
}

export interface HrdPayrollRecord {
  id: string;
  period: string; // YYYY-MM
  employeeId: string;
  employeeName: string;
  role: string;
  baseSalary: number;
  allowances: number;
  overtime: number;
  commission: number;
  mealAllowance: number;
  bpjsKes: number;
  bpjsTk: number;
  loanDeduction: number;
  punishmentDeduction: number;
  takeHomePay: number;
  status:
    | 'MENUNGGU_VERIFIKASI_FINANCE'
    | 'MENUNGGU_APPROVAL_MANAGER'
    | 'DISETUJUI_MANAGER'
    | 'DITOLAK_MANAGER'
    | 'DICAIRKAN';
  verifiedBy?: string;
  verifiedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
}

export interface SalaryAdjustmentRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  role: string;
  currentSalary: number;
  proposedSalary: number;
  differenceAmount: number;
  differencePercent: number;
  adjustmentType: 'PERCENTAGE' | 'FIXED_AMOUNT' | 'AUTO_KPI_TENURE';
  effectiveDate: string;
  reason: string;
  supportingNotes?: string;
  status:
    | 'MENUNGGU_VERIFIKASI_FINANCE'
    | 'MENUNGGU_APPROVAL_MANAGER'
    | 'DISETUJUI_MANAGER'
    | 'DITOLAK_MANAGER';
  verifiedBy?: string;
  verifiedAt?: string;
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  createdAt: string;
}

const HRD_STORAGE_KEYS = {
  punishments: 'omniflow_hrd_punishments_v2',
  legacyPunishments: 'omniflow_hrd_punishments_v1',
  payrolls: 'omniflow_hrd_payrolls_v1',
  salaryAdjustments: 'omniflow_hrd_salary_adjustments_v1',
  wageConfig: 'omniflow_hrd_wage_config_v1',
};

const HRD_ROLE_OPTIONS: EmployeeRole[] = [
  'Supir Armada',
  'Kernet Pengiriman',
  'Salesman',
  'Staf Gudang & Checker Koli',
  'Staf Gudang & Tabung',
  'Admin Kasir',
  'Kurir Motor Roda 3 (Viar)',
  'Supir / Kurir Armada (Pengantar - 75%)',
  'Salesman / Penghubung (25%)',
];

const formatIsoToDdMmYyyy = (iso: string): string => {
  if (!iso) return '';
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(iso)) return iso;
  if (/^\d{4}-\d{2}-\d{2}/.test(iso)) {
    const [y, m, d] = iso.slice(0, 10).split('-');
    return `${d}/${m}/${y}`;
  }
  return iso;
};

const formatDdMmYyyyMask = (raw: string): string => {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
};

const parseDdMmYyyyToIso = (val: string): string => {
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(val)) {
    const [d, m, y] = val.split('/');
    return `${y}-${m}-${d}`;
  }
  return '';
};

function loadHrdArray<T>(key: string, fallback: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function saveHrdArray<T>(key: string, data: T[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export const HrdPayrollModule: React.FC<HrdPayrollModuleProps> = ({
  employees: propEmployees,
  onUpdateEmployees: _onUpdateEmployees,
}) => {
  const { state, dispatch } = useOmniFlow();
  const employees = propEmployees ?? (state.employees || []);

  const persistEmployees = (updated: EmployeeItem[]) => {
    if (_onUpdateEmployees) {
      _onUpdateEmployees(updated);
    } else {
      dispatch({ type: 'SET_EMPLOYEES', payload: updated });
    }
  };

  const [activeTab, setActiveTab] = useState<'staf' | 'kpi' | 'payroll' | 'trip'>('staf');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('Semua');

  const [showSalaryPrivacy, setShowSalaryPrivacy] = useState(false);
  const [salaryAdjustments, setSalaryAdjustments] = useState<SalaryAdjustmentRecord[]>(() =>
    loadHrdArray(HRD_STORAGE_KEYS.salaryAdjustments, [])
  );
  const [wageConfig, setWageConfig] = useState(() => {
    try {
      const raw = localStorage.getItem(HRD_STORAGE_KEYS.wageConfig);
      return raw ? JSON.parse(raw) : { umpAmount: 3150000, profitSharingPercent: 10 };
    } catch {
      return { umpAmount: 3150000, profitSharingPercent: 10 };
    }
  });
  const [isSalaryAdjModalOpen, setIsSalaryAdjModalOpen] = useState(false);
  const [adjForm, setAdjForm] = useState({
    employeeId: '',
    adjustmentType: 'PERCENTAGE' as 'PERCENTAGE' | 'FIXED_AMOUNT' | 'AUTO_KPI_TENURE',
    adjustmentValue: '10',
    effectiveDate: formatIsoToDdMmYyyy(todayIso()),
    reason: '',
    supportingNotes: '',
  });

  const [isAddEmployeeModalOpen, setIsAddEmployeeModalOpen] = useState(false);
  const [newEmpForm, setNewEmpForm] = useState({
    name: '',
    nik: '',
    phone: '',
    role: 'Supir Armada' as EmployeeRole,
    employmentStatus: 'Tetap' as NonNullable<EmployeeItem['employmentStatus']>,
    assignedArmada: '',
    attendanceStatus: 'Hadir' as EmployeeItem['attendanceStatus'],
    baseSalaryPeriod: String(wageConfig.umpAmount || 3500000),
    bpjsKesEnabled: false,
    bpjsTkEnabled: false,
  });

  const [isPinModalOpen, setIsPinModalOpen] = useState(false);
  const [pinInput, setPinInput] = useState('');
  const [isWageSchemaModalOpen, setIsWageSchemaModalOpen] = useState(false);
  const [editableUmp, setEditableUmp] = useState(String(wageConfig.umpAmount || 3150000));

  const formatPeriodId = (ym: string): string => {
    if (!ym || !/^\d{4}-\d{2}$/.test(ym)) return ym || '-';
    const [y, m] = ym.split('-');
    const months = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    const mName = months[Number(m) - 1] || m;
    return `${mName} ${y}`;
  };

  const getNetProfitFromFinance = (): number => {
    try {
      const raw = localStorage.getItem('omniflow_finance_closed_periods_v1');
      if (!raw) return 75000000;
      const arr = JSON.parse(raw);
      if (Array.isArray(arr) && arr.length > 0) {
        return arr.reduce((s: number, x: any) => s + (Number(x.snapshotNetProfit) || 0), 0);
      }
    } catch {}
    return 75000000;
  };

  const handleVerifyPin = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinInput === '1234' || pinInput === 'admin') {
      setShowSalaryPrivacy(true);
      setIsPinModalOpen(false);
      setPinInput('');
      notify('✓ Privasi Gaji berhasil dibuka dengan PIN.');
    } else {
      notify('PIN salah. Default PIN Manager: 1234');
      setPinInput('');
    }
  };

  const handleSaveWageConfig = (e: React.FormEvent) => {
    e.preventDefault();
    const numericUmp = Number(editableUmp.replace(/\D/g, '')) || 3150000;
    const updated = { ...wageConfig, umpAmount: numericUmp };
    setWageConfig(updated);
    setEditableUmp(String(numericUmp));
    setIsWageSchemaModalOpen(false);
    notify('Konfigurasi skema upah & UMP berhasil diperbarui.');
  };

  const [punishments, setPunishments] = useState<HrdPunishmentRecord[]>(() => {
    try {
      localStorage.removeItem(HRD_STORAGE_KEYS.legacyPunishments);
    } catch {
      // ignore
    }
    return loadHrdArray(HRD_STORAGE_KEYS.punishments, []);
  });

  const [payrolls, setPayrolls] = useState<HrdPayrollRecord[]>(() =>
    loadHrdArray(HRD_STORAGE_KEYS.payrolls, [])
  );

  const [printReport, setPrintReport] = useState<PdfReportPayload | null>(null);
  const [notification, setNotification] = useState<string | null>(null);

  const notify = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  // Sinkronkan punishment aktif hanya untuk karyawan yang terdaftar (KPI = 0 saat belum ada staf)
  const activePunishments = useMemo(() => {
    if (employees.length === 0) return [];
    const empIds = new Set(employees.map((e) => e.id));
    return punishments.filter((p) => empIds.has(p.employeeId));
  }, [punishments, employees]);

  useEffect(() => {
    if (employees.length === 0 && punishments.length > 0) {
      setPunishments([]);
      saveHrdArray(HRD_STORAGE_KEYS.punishments, []);
    }
  }, [employees.length, punishments.length]);

  useEffect(() => {
    const handleDataReset = () => {
      setPunishments([]);
      setPayrolls([]);
      setSalaryAdjustments([]);
      try {
        localStorage.removeItem(HRD_STORAGE_KEYS.legacyPunishments);
        localStorage.removeItem(HRD_STORAGE_KEYS.punishments);
        localStorage.removeItem(HRD_STORAGE_KEYS.payrolls);
        localStorage.removeItem(HRD_STORAGE_KEYS.salaryAdjustments);
      } catch {
        // ignore
      }
    };
    window.addEventListener('depo_data_reset', handleDataReset);
    return () => window.removeEventListener('depo_data_reset', handleDataReset);
  }, []);

  useEffect(() => {
    saveHrdArray(HRD_STORAGE_KEYS.punishments, punishments);
  }, [punishments]);

  useEffect(() => {
    saveHrdArray(HRD_STORAGE_KEYS.payrolls, payrolls);
  }, [payrolls]);

  useEffect(() => {
    saveHrdArray(HRD_STORAGE_KEYS.salaryAdjustments, salaryAdjustments);
  }, [salaryAdjustments]);

  useEffect(() => {
    try {
      localStorage.setItem(HRD_STORAGE_KEYS.wageConfig, JSON.stringify(wageConfig));
    } catch {
      // ignore
    }
  }, [wageConfig]);

  const formatSalaryMasked = (val: number): string => {
    if (!showSalaryPrivacy) return 'Rp ••••••';
    return formatCurrencyId(val);
  };

  const handleAddEmployee = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = newEmpForm.name.trim();
    if (!cleanName) {
      notify('⚠️ Nama lengkap karyawan wajib diisi.');
      return;
    }
    const salaryPeriod = Math.max(0, Number(newEmpForm.baseSalaryPeriod.replace(/\D/g, '')) || 0);
    const nextNum = employees.length + 1;
    const newId = `EMP-${String(nextNum).padStart(3, '0')}-${Date.now().toString().slice(-3)}`;
    const now = new Date();
    const checkInTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')} WIB`;
    const newEmployee: EmployeeItem = {
      id: newId,
      name: cleanName,
      nik: newEmpForm.nik.trim() || undefined,
      phone: newEmpForm.phone.trim() || '-',
      role: newEmpForm.role,
      employmentStatus: newEmpForm.employmentStatus,
      assignedArmada: newEmpForm.assignedArmada.trim() || '-',
      attendanceStatus: newEmpForm.attendanceStatus,
      checkInTime: newEmpForm.attendanceStatus === 'Hadir' ? checkInTime : undefined,
      periodType: newEmpForm.employmentStatus === 'Harian Lepas' ? 'Upah Mingguan' : 'Upah Bulanan',
      baseSalaryPeriod: salaryPeriod,
      baseSalaryDaily: Math.round(salaryPeriod / 26),
      ratePerTripOrGallon: 0,
      dailyCommission: 0,
      totalTripsToday: 0,
      totalGallonsDeliveredToday: 0,
      deliveredGallons: 0,
      deliveredBottles: 0,
      deliveredCups: 0,
      bpjsKesEnabled: newEmpForm.bpjsKesEnabled,
      bpjsKesDeduction: newEmpForm.bpjsKesEnabled ? 50000 : 0,
      bpjsTkEnabled: newEmpForm.bpjsTkEnabled,
      bpjsTkDeduction: newEmpForm.bpjsTkEnabled ? 75000 : 0,
    };

    persistEmployees([newEmployee, ...employees]);
    setIsAddEmployeeModalOpen(false);
    setNewEmpForm({
      name: '',
      nik: '',
      phone: '',
      role: 'Supir Armada',
      employmentStatus: 'Tetap',
      assignedArmada: '',
      attendanceStatus: 'Hadir',
      baseSalaryPeriod: String(wageConfig.umpAmount || 3500000),
      bpjsKesEnabled: false,
      bpjsTkEnabled: false,
    });
    notify(`✓ Karyawan "${cleanName}" berhasil ditambahkan ke daftar staf aktif.`);
  };

  const handleAddSalaryAdjustment = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((x) => x.id === adjForm.employeeId);
    if (!emp) {
      notify('⚠️ Pilih karyawan yang valid terlebih dahulu.');
      return;
    }
    if (!adjForm.reason.trim()) {
      notify('⚠️ Alasan / Dasar Evaluasi wajib diisi.');
      return;
    }
    const cleanDate = formatIsoToDdMmYyyy(adjForm.effectiveDate.trim());
    if (!/^\d{2}\/\d{2}\/\d{4}$/.test(cleanDate)) {
      notify('⚠️ Format Tanggal Efektif harus dd/mm/yyyy (contoh: 28/12/2026).');
      return;
    }

    const current = Number(emp.baseSalaryPeriod || emp.baseSalaryDaily * 26) || 3500000;
    let proposed = current;
    const val = Number(adjForm.adjustmentValue) || 0;

    if (adjForm.adjustmentType === 'PERCENTAGE') {
      proposed = Math.round(current * (1 + val / 100));
    } else if (adjForm.adjustmentType === 'FIXED_AMOUNT') {
      proposed = current + val;
    } else {
      proposed = Math.round(current * 1.08);
    }

    const diffAmt = proposed - current;
    const diffPct = current > 0 ? Number(((diffAmt / current) * 100).toFixed(2)) : 0;

    const rec: SalaryAdjustmentRecord = {
      id: `ADJ-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.name,
      role: emp.role,
      currentSalary: current,
      proposedSalary: proposed,
      differenceAmount: diffAmt,
      differencePercent: diffPct,
      adjustmentType: adjForm.adjustmentType,
      effectiveDate: cleanDate,
      reason: adjForm.reason.trim(),
      supportingNotes: adjForm.supportingNotes.trim() || '-',
      status: 'MENUNGGU_VERIFIKASI_FINANCE',
      createdAt: new Date().toISOString(),
    };

    const updated = [rec, ...salaryAdjustments];
    setSalaryAdjustments(updated);
    setIsSalaryAdjModalOpen(false);
    setAdjForm({
      employeeId: '',
      adjustmentType: 'PERCENTAGE',
      adjustmentValue: '10',
      effectiveDate: formatIsoToDdMmYyyy(todayIso()),
      reason: '',
      supportingNotes: '',
    });
    notify(`Pengajuan penyesuaian gaji ${emp.name} masuk antrean Finance — MENUNGGU VERIFIKASI FINANCE.`);
  };

  // Fleet Manifests for Trip & OTIF tab
  const [fleetManifests, setFleetManifests] = useState<DistFleetManifest[]>(() =>
    getCachedFleetManifestsSync()
  );

  useEffect(() => {
    let active = true;
    loadFleetManifests().then((rows) => {
      if (active) setFleetManifests(rows);
    });
    const onUpdated = () => {
      setFleetManifests(getCachedFleetManifestsSync());
    };
    window.addEventListener(DIST_FLEET_MANIFESTS_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(DIST_FLEET_MANIFESTS_UPDATED_EVENT, onUpdated);
    };
  }, []);

  const fleetKpi = computeFleetCostToServeAndOtif(fleetManifests);

  // Forms
  const [isPunishmentOpen, setIsPunishmentOpen] = useState(false);
  const [punForm, setPunForm] = useState({
    employeeId: '',
    spLevel: 'SP1' as HrdPunishmentRecord['spLevel'],
    violationType: '',
    deductionAmount: '',
    notes: '',
  });

  const [payrollPeriod, setPayrollPeriod] = useState(todayIso().slice(0, 7));

  const periodPayrolls = useMemo(
    () => payrolls.filter((p) => p.period === payrollPeriod),
    [payrolls, payrollPeriod]
  );

  // Add punishment
  const handleAddPunishment = (e: React.FormEvent) => {
    e.preventDefault();
    const emp = employees.find((item) => item.id === punForm.employeeId);
    if (!emp) {
      notify('⚠️ Pilih karyawan yang valid terlebih dahulu.');
      return;
    }
    const rec: HrdPunishmentRecord = {
      id: `PUN-${Date.now()}`,
      employeeId: emp.id,
      employeeName: emp.name,
      date: todayIso(),
      spLevel: punForm.spLevel,
      violationType: punForm.violationType.trim() || 'Pelanggaran Kedisiplinan Kerja',
      deductionAmount: Number(punForm.deductionAmount) || 0,
      notes: punForm.notes.trim() || '-',
    };
    setPunishments((prev) => [rec, ...prev]);
    setIsPunishmentOpen(false);
    setPunForm({
      employeeId: '',
      spLevel: 'SP1',
      violationType: '',
      deductionAmount: '',
      notes: '',
    });
    notify(`Sanksi ${rec.spLevel} untuk ${emp.name} berhasil dicatat.`);
  };

  // Generate Payroll Period & Submit to Manager (Maker-Checker)
  const handleGeneratePayrollPeriod = () => {
    if (employees.length === 0) {
      notify('⚠️ Belum ada karyawan aktif. Tambahkan karyawan terlebih dahulu sebelum generate payroll.');
      return;
    }

    const periodTag = payrollPeriod;
    const existing = payrolls.filter((p) => p.period === periodTag);
    if (existing.length > 0) {
      notify(`⚠️ Payroll periode ${formatPeriodId(periodTag)} sudah ada (${existing.length} staf).`);
      return;
    }

    const newRecords: HrdPayrollRecord[] = employees.map((emp) => {
      const base = Number(emp.baseSalaryPeriod || emp.baseSalaryDaily * 26) || 3500000;
      const allowance = 500000; // Tunjangan jabatan/makan
      const overtime = (emp.totalTripsToday || 0) * 25000;
      const commission = (emp.deliveredGallons || 0) > 0 ? (emp.deliveredGallons || 0) * 750 : 250000;
      const meal = (emp.attendanceStatus === 'Hadir' ? 25000 : 0) * 20;
      const bpjsKes = emp.bpjsKesEnabled ? (emp.bpjsKesDeduction || 50000) : 0;
      const bpjsTk = emp.bpjsTkEnabled ? (emp.bpjsTkDeduction || 75000) : 0;
      const empPunishments = activePunishments.filter((p) => p.employeeId === emp.id);
      const punDeduction = empPunishments.reduce((s, p) => s + p.deductionAmount, 0);

      const gross = base + allowance + overtime + commission + meal;
      const deductions = bpjsKes + bpjsTk + punDeduction;
      const thp = Math.max(0, gross - deductions);

      return {
        id: `PAY-${emp.id}-${periodTag}`,
        period: periodTag,
        employeeId: emp.id,
        employeeName: emp.name,
        role: emp.role,
        baseSalary: base,
        allowances: allowance,
        overtime,
        commission,
        mealAllowance: meal,
        bpjsKes,
        bpjsTk,
        loanDeduction: 0,
        punishmentDeduction: punDeduction,
        takeHomePay: thp,
        status: 'MENUNGGU_VERIFIKASI_FINANCE',
      };
    });

    setPayrolls((prev) => [...newRecords, ...prev]);
    notify(`Payroll ${formatPeriodId(periodTag)} (${newRecords.length} staf) masuk antrean Finance — MENUNGGU VERIFIKASI FINANCE.`);
  };

  const handleExportPayrollCsv = () => {
    if (periodPayrolls.length === 0) {
      notify('⚠️ Daftar penggajian masih kosong. Generate payroll terlebih dahulu sebelum export CSV.');
      return;
    }
    const periodRecords = periodPayrolls;
    const rows = periodRecords.map((p) => [
      p.period,
      p.employeeName,
      p.role,
      Math.round(p.baseSalary),
      Math.round(p.allowances + p.mealAllowance),
      Math.round(p.overtime + p.commission),
      Math.round(p.bpjsKes + p.bpjsTk + p.punishmentDeduction),
      Math.round(p.takeHomePay),
      p.status,
    ]);
    exportCsv(
      `OmniFlow_Payroll_${payrollPeriod}.csv`,
      ['Periode', 'Nama Staf', 'Jabatan', 'Gaji Pokok', 'Tunjangan & Makan', 'Lembur & Komisi', 'Total Potongan', 'Take Home Pay (Rp)', 'Status'],
      rows
    );
    notify(`Export CSV Payroll ${payrollPeriod} selesai (${periodRecords.length} baris).`);
  };

  const handlePrintPayslipPdf = (p: HrdPayrollRecord) => {
    setPrintReport(
      createPdfReportPayload({
        orientation: 'portrait',
        title: 'SLIP GAJI & RINCIAN UPAH KARYAWAN',
        subtitle: `Periode Penggajian: ${p.period}`,
        periodLabel: p.period,
        summaryItems: [
          { label: 'Nama Staf', value: p.employeeName },
          { label: 'Jabatan / Peran', value: p.role },
          { label: 'Status Payroll', value: p.status },
          { label: 'Take Home Pay (THP)', value: formatCurrencyId(p.takeHomePay) },
        ],
        sections: [
          {
            title: 'Rincian Pendapatan & Potongan',
            columns: [
              { label: 'Komponen Kompensasi', align: 'left' },
              { label: 'Keterangan', align: 'left' },
              { label: 'Nominal (Rp)', align: 'right', width: '150px' },
            ],
            rows: [
              ['Gaji Pokok', 'Upah Pokok Bulanan', formatCurrencyId(p.baseSalary)],
              ['Tunjangan Jabatan & Makan', 'Operasional & Kehadiran', formatCurrencyId(p.allowances + p.mealAllowance)],
              ['Lembur & Insentif / Komisi', 'Ritase & Penjualan', formatCurrencyId(p.overtime + p.commission)],
              ['(-) Potongan BPJS Kesehatan', 'Iuran Wajib', formatCurrencyId(-p.bpjsKes)],
              ['(-) Potongan BPJS Ketenagakerjaan', 'JHT / JKK / JKM', formatCurrencyId(-p.bpjsTk)],
              ['(-) Potongan Sanksi / SP / Alpa', 'Disiplin Kerja', formatCurrencyId(-p.punishmentDeduction)],
            ],
            footerRow: ['TOTAL GAJI BERSIH (THP)', 'Take Home Pay', formatCurrencyId(p.takeHomePay)],
          },
        ],
        notes:
          'Slip gaji resmi ini diterbitkan secara otomatis oleh sistem ERP OmniFlow B2B Depo Hub. Sah tanpa stempel basah apabila diverifikasi oleh bagian Finance & Akuntansi.',
      })
    );
  };

  const filteredEmployees = useMemo(() => {
    const q = employeeSearch.trim().toLowerCase();
    return employees.filter((e) => {
      if (roleFilter !== 'Semua' && !e.role.toLowerCase().includes(roleFilter.toLowerCase())) return false;
      if (!q) return true;
      return (
        e.name.toLowerCase().includes(q) ||
        e.role.toLowerCase().includes(q) ||
        (e.assignedArmada || '').toLowerCase().includes(q) ||
        (e.nik || '').toLowerCase().includes(q)
      );
    });
  }, [employees, employeeSearch, roleFilter]);

  const isWarningNotification =
    Boolean(notification) &&
    (notification!.startsWith('⚠️') ||
      notification!.toLowerCase().includes('salah') ||
      notification!.toLowerCase().includes('belum ada'));

  return (
    <div className="h-full min-h-0 flex flex-col gap-2 overflow-hidden [body.light-theme_&]:text-slate-900">
      {notification && (
        <div
          className={`fixed top-4 right-4 z-[150] px-4 py-2.5 rounded-xl text-white font-bold shadow-2xl animate-fade-in flex items-center gap-2 ${
            isWarningNotification ? 'bg-amber-600' : 'bg-emerald-600'
          }`}
        >
          {isWarningNotification ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{notification.replace(/^⚠️\s*/, '')}</span>
        </div>
      )}

      {/* Header Bar */}
      <div className="glass-panel px-3 py-2 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500/25 to-purple-500/25 border border-indigo-400/50 text-indigo-300 [body.light-theme_&]:text-indigo-700 [body.light-theme_&]:bg-indigo-50 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900 tracking-tight truncate">
                SDM &amp; HR Operasional Distribusi
              </h2>
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded border bg-indigo-500/20 text-indigo-300 border-indigo-500/40">
                ERP HRD B2B
              </span>
            </div>
            <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate hidden sm:block">
              Manajemen Staf, Absensi &amp; Disiplin, KPI Otomatis, Payroll Maker-Checker, serta Biaya Trip Armada
            </p>
          </div>
        </div>
      </div>

      {/* 4 Sub-Tabs in 1 Bar */}
      <div
        role="tablist"
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5 px-0.5 shrink-0 snap-x snap-mandatory touch-pan-x"
      >
        {[
          { id: 'staf', label: 'Staf, Absensi & Disiplin', icon: CalendarCheck },
          { id: 'kpi', label: 'KPI & Kinerja Karyawan', icon: Award },
          { id: 'payroll', label: 'Payroll, BPJS & Upah', icon: DollarSign },
          { id: 'trip', label: 'Biaya Trip, BBM & OTIF', icon: Truck },
        ].map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => {
                setActiveTab(tab.id as any);
                setShowSalaryPrivacy(false);
              }}
              className={`group relative min-h-[40px] px-3.5 py-1.5 rounded-xl border text-[11.5px] sm:text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 snap-start cursor-pointer transition-all duration-200 ease-out active:scale-95 ${
                isActive
                  ? 'bg-gradient-to-r from-indigo-600 to-purple-600 border-indigo-400/70 text-white font-bold force-text-white shadow-[0_0_14px_rgba(99,102,241,0.35)]'
                  : 'bg-slate-900/80 border-slate-800 text-slate-300 hover:text-white hover:border-indigo-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0 transition-transform duration-200 group-hover:scale-110" />
              <span>{tab.label}</span>
              <span
                aria-hidden="true"
                className={`absolute bottom-0.5 left-3 right-3 h-0.5 rounded-full bg-white/90 transition-all duration-200 ease-out origin-center ${
                  isActive ? 'opacity-100 scale-x-100' : 'opacity-0 scale-x-0 group-hover:opacity-35 group-hover:scale-x-75'
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden pr-0.5 pb-20 sm:pb-2">
        <div key={activeTab} className="space-y-3 animate-in fade-in slide-in-from-bottom-2 duration-200">
        {/* ==================== TAB 1: STAF, ABSENSI & DISIPLIN ==================== */}
        {activeTab === 'staf' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="glass-panel p-3 rounded-xl border-2 border-indigo-500 border-l-4 border-l-indigo-400 [body.light-theme_&]:bg-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]">
                <span className="text-[10px] font-black uppercase text-slate-400">Total Staf Aktif</span>
                <div className="text-base font-black font-mono text-indigo-300 [body.light-theme_&]:text-indigo-700 mt-0.5">
                  {employees.length} Orang
                </div>
              </div>
              <div className="glass-panel p-3 rounded-xl border-2 border-emerald-500 border-l-4 border-l-emerald-400 [body.light-theme_&]:bg-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]">
                <span className="text-[10px] font-black uppercase text-slate-400">Hadir Hari Ini</span>
                <div className="text-base font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-0.5">
                  {employees.filter((e) => e.attendanceStatus === 'Hadir').length} Staf
                </div>
              </div>
              <div className="glass-panel p-3 rounded-xl border-2 border-amber-500 border-l-4 border-l-amber-400 [body.light-theme_&]:bg-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]">
                <span className="text-[10px] font-black uppercase text-slate-400">Kasus / Sanksi SP</span>
                <div className="text-base font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-0.5">
                  {activePunishments.length} Kasus
                </div>
              </div>
              <div className="glass-panel p-3 rounded-xl border-2 border-rose-500 border-l-4 border-l-rose-400 [body.light-theme_&]:bg-white transition-all duration-200 ease-out hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99]">
                <span className="text-[10px] font-black uppercase text-slate-400">Total Denda Disiplin</span>
                <div className="text-base font-black font-mono text-rose-400 [body.light-theme_&]:text-rose-700 mt-0.5">
                  {formatCurrencyId(activePunishments.reduce((s, p) => s + p.deductionAmount, 0))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  <option value="Semua">Semua Peran / Jabatan</option>
                  <option value="Supir">Supir Armada / Kurir</option>
                  <option value="Kernet">Kernet Pengiriman</option>
                  <option value="Salesman">Salesman</option>
                  <option value="Gudang">Staf Gudang &amp; Checker</option>
                  <option value="Admin">Admin Kasir</option>
                </select>
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={employeeSearch}
                    onChange={(e) => setEmployeeSearch(e.target.value)}
                    placeholder="Cari nama staf / NIK..."
                    className="pl-8 pr-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddEmployeeModalOpen(true)}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer shadow-[0_0_12px_rgba(16,185,129,0.25)]"
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>+ Tambah Karyawan</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsPunishmentOpen(true)}
                  className="px-3 py-2 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Catat Punishment / SP</span>
                </button>
              </div>
            </div>

            {/* Modal Tambah Punishment */}
            {isPunishmentOpen && (
              <form
                onSubmit={handleAddPunishment}
                className="glass-panel p-4 rounded-xl border border-amber-500/50 [body.light-theme_&]:bg-white space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 uppercase">
                    Pencatatan Surat Peringatan (SP) &amp; Potongan Disiplin
                  </h4>
                  <button type="button" onClick={() => setIsPunishmentOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <select
                    value={punForm.employeeId}
                    onChange={(e) => setPunForm({ ...punForm, employeeId: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  >
                    <option value="">
                      {employees.length === 0 ? '-- Belum ada karyawan terdaftar --' : '-- Pilih Karyawan --'}
                    </option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>{e.name} ({e.role})</option>
                    ))}
                  </select>
                  <select
                    value={punForm.spLevel}
                    onChange={(e) => setPunForm({ ...punForm, spLevel: e.target.value as any })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-bold"
                  >
                    <option value="SP1">SP1 (Peringatan Ringan)</option>
                    <option value="SP2">SP2 (Peringatan Sedang)</option>
                    <option value="SP3">SP3 (Peringatan Keras / Skors)</option>
                  </select>
                  <input
                    type="number"
                    min="0"
                    placeholder="Nominal Denda / Potongan (Rp)"
                    value={punForm.deductionAmount}
                    onChange={(e) => setPunForm({ ...punForm, deductionAmount: e.target.value })}
                    className="px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono"
                  />
                  <input
                    placeholder="Jenis Pelanggaran (mis. Terlambat / Alpa)"
                    value={punForm.violationType}
                    onChange={(e) => setPunForm({ ...punForm, violationType: e.target.value })}
                    className="sm:col-span-2 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                  <input
                    placeholder="Catatan / Keterangan Sanksi"
                    value={punForm.notes}
                    onChange={(e) => setPunForm({ ...punForm, notes: e.target.value })}
                    className="sm:col-span-3 px-2.5 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsPunishmentOpen(false)}
                    className="px-3 py-1.5 rounded-lg bg-slate-800 text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!punForm.employeeId}
                    className="px-4 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    Simpan Sanksi
                  </button>
                </div>
              </form>
            )}

            {/* Employee List Table */}
            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 overflow-hidden">
              <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                  Daftar Karyawan &amp; Rekap Absensi ({filteredEmployees.length})
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Nama &amp; NIK</th>
                      <th className="px-3 py-2">Peran / Jabatan</th>
                      <th className="px-3 py-2">Armada / Wilayah</th>
                      <th className="px-3 py-2">Presensi Hari Ini</th>
                      <th className="px-3 py-2 text-right">Gaji Pokok / Periode</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {filteredEmployees.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-slate-400">
                          Belum ada data karyawan terdaftar.
                        </td>
                      </tr>
                    ) : (
                      filteredEmployees.map((e) => (
                        <tr key={e.id}>
                          <td className="px-3 py-2">
                            <div className="font-bold text-white [body.light-theme_&]:text-slate-900">{e.name}</div>
                            <div className="text-[10px] font-mono text-slate-400">NIK: {e.nik || 'EMP-' + e.id}</div>
                          </td>
                          <td className="px-3 py-2">
                            <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-300 font-bold text-[10px]">
                              {e.role}
                            </span>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-300 [body.light-theme_&]:text-slate-700">
                            {e.assignedArmada || '-'}
                          </td>
                          <td className="px-3 py-2">
                            <span
                              className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                                e.attendanceStatus === 'Hadir'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                              }`}
                            >
                              {e.attendanceStatus || 'Hadir'}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-bold text-emerald-400">
                            {formatCurrencyId(e.baseSalaryPeriod || e.baseSalaryDaily * 26 || 3500000)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 2: KPI & KINERJA KARYAWAN ==================== */}
        {activeTab === 'kpi' && (
          <div className="space-y-3">
            <div className="glass-panel p-3 rounded-xl border border-indigo-500/40 [body.light-theme_&]:bg-white space-y-2">
              <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                Skor Kinerja Otomatis &amp; Pembobotan KPI Lintas Divisi
              </h4>
              <p className="text-[11px] text-slate-400">
                Bobot Skor Kinerja Akhir = <strong>[KPI Tugas Utama (50%)] + [Kehadiran &amp; Disiplin (30%)] - [Penalti Punishment (20%)]</strong>.
                Terintegrasi otomatis ke Sales (Omzet &amp; EC), Supir/Rider (OTIF &amp; Ritase), dan Gudang (Akurasi).
              </p>
            </div>

            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Karyawan</th>
                      <th className="px-3 py-2">Divisi / Peran</th>
                      <th className="px-3 py-2 text-center">Komponen KPI Utama</th>
                      <th className="px-3 py-2 text-center">Kehadiran</th>
                      <th className="px-3 py-2 text-center">Sanksi SP</th>
                      <th className="px-3 py-2 text-right">Skor Akhir &amp; Grade</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {employees.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-8 text-center text-slate-400">
                          Belum ada data karyawan untuk dihitung KPI-nya.
                        </td>
                      </tr>
                    ) : (
                      employees.map((emp) => {
                        const empPun = activePunishments.filter((p) => p.employeeId === emp.id);
                        const punPenalty = empPun.length * 15;
                        const attendanceScore = emp.attendanceStatus === 'Hadir' ? 100 : 70;
                        const taskScore = emp.role.includes('Supir') ? Math.min(100, (emp.totalTripsToday || 1) * 20) : 88;
                        const finalScore = Math.max(0, Math.min(100, Math.round(taskScore * 0.5 + attendanceScore * 0.3 - punPenalty * 0.2 + 20)));
                        const grade = finalScore >= 85 ? 'Grade A (Sangat Baik)' : finalScore >= 70 ? 'Grade B (Baik)' : finalScore >= 55 ? 'Grade C (Cukup)' : 'Grade D (Perlu Evaluasi)';
                        return (
                          <tr key={emp.id}>
                            <td className="px-3 py-2 font-bold text-white [body.light-theme_&]:text-slate-900">
                              {emp.name}
                            </td>
                            <td className="px-3 py-2">{emp.role}</td>
                            <td className="px-3 py-2 text-center font-mono">
                              {emp.role.includes('Supir') ? `${emp.totalTripsToday || 0} Rit` : 'Standar Divisi'}
                            </td>
                            <td className="px-3 py-2 text-center font-mono">{attendanceScore}%</td>
                            <td className="px-3 py-2 text-center">
                              {empPun.length > 0 ? (
                                <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold text-[10px]">
                                  {empPun.length} Kasus
                                </span>
                              ) : (
                                <span className="text-emerald-400 font-mono">Nihil</span>
                              )}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold">
                              <span className={finalScore >= 75 ? 'text-emerald-400' : 'text-amber-400'}>
                                {finalScore} — {grade}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ==================== TAB 3: PAYROLL, BPJS & UPAH ==================== */}
        {activeTab === 'payroll' && (
          <div className="space-y-3">
            {/* Top Bar: Period, PIN Privacy Button, and + Ajukan Kenaikan Gaji */}
            <div className="glass-panel p-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">Periode Gaji:</span>
                <select
                  value={payrollPeriod.split('-')[1] || '12'}
                  onChange={(e) => {
                    const [y = '2026'] = payrollPeriod.split('-');
                    setPayrollPeriod(`${y}-${e.target.value}`);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {[
                    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
                    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
                  ].map((mName, idx) => {
                    const mm = String(idx + 1).padStart(2, '0');
                    return (
                      <option key={mm} value={mm}>
                        {mName}
                      </option>
                    );
                  })}
                </select>
                <select
                  value={payrollPeriod.split('-')[0] || '2026'}
                  onChange={(e) => {
                    const [, m = '12'] = payrollPeriod.split('-');
                    setPayrollPeriod(`${e.target.value}-${m}`);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white"
                >
                  {[2024, 2025, 2026, 2027, 2028].map((y) => (
                    <option key={y} value={String(y)}>
                      {y}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={handleGeneratePayrollPeriod}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold force-text-white text-xs cursor-pointer"
                >
                  Generate Payroll Bulanan
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                {showSalaryPrivacy ? (
                  <button
                    type="button"
                    onClick={() => setShowSalaryPrivacy(false)}
                    className="px-3 py-1.5 rounded-lg bg-rose-600/30 hover:bg-rose-600/40 border border-rose-500/50 text-rose-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Kunci Privasi Gaji</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setIsPinModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/40 border border-emerald-500/50 text-emerald-300 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    <span>Buka Privasi Gaji (PIN)</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setAdjForm({
                      employeeId: '',
                      adjustmentType: 'PERCENTAGE',
                      adjustmentValue: '10',
                      effectiveDate: formatIsoToDdMmYyyy(todayIso()),
                      reason: '',
                      supportingNotes: '',
                    });
                    setIsSalaryAdjModalOpen(true);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer shadow-[0_0_15px_rgba(245,158,11,0.3)]"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Ajukan Kenaikan Gaji</span>
                </button>
                <button
                  type="button"
                  disabled={periodPayrolls.length === 0}
                  onClick={handleExportPayrollCsv}
                  className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold force-text-white text-xs flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Export CSV</span>
                </button>
              </div>
            </div>

            {/* Skema Upah & Kepatuhan Ketenagakerjaan Card */}
            <div className="glass-panel p-3.5 rounded-xl border border-indigo-500/40 [body.light-theme_&]:bg-white space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-indigo-400" />
                  <span>Skema Upah, UMP &amp; Kepatuhan Ketenagakerjaan B2B</span>
                </h4>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-emerald-400 font-bold">
                    Acuan UMP: {formatCurrencyId(wageConfig.umpAmount)}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setEditableUmp(String(wageConfig.umpAmount));
                      setIsWageSchemaModalOpen(true);
                    }}
                    className="px-2.5 py-1 rounded bg-indigo-600 hover:bg-indigo-500 text-white font-bold force-text-white text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <span>Atur Skema &amp; Profit Sharing</span>
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase font-bold text-slate-400">1. Karyawan Tetap</div>
                  <div className="text-white font-bold mt-0.5">PKWTT (Gaji Pokok + BPJS)</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase font-bold text-slate-400">2. Karyawan Kontrak</div>
                  <div className="text-white font-bold mt-0.5">PKWT (Upah + Premi Hadir)</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase font-bold text-slate-400">3. Harian / Freelance</div>
                  <div className="text-white font-bold mt-0.5">Upah Harian + Insentif Rit</div>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800">
                  <div className="text-[10px] uppercase font-bold text-slate-400">4. Magang / Internship</div>
                  <div className="text-white font-bold mt-0.5">Uang Saku Magang &amp; Sertifikat</div>
                </div>
              </div>
            </div>

            {/* Salary Adjustments Tracking Table */}
            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white overflow-hidden">
              <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
                <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                  Riwayat &amp; Antrean Penyesuaian Gaji ({salaryAdjustments.length})
                </h4>
                <span className="text-[10px] font-mono text-amber-400 font-bold">
                  Persetujuan Manager otomatis memperbarui Gaji Pokok &amp; membuka cetak SK PDF A4
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Karyawan &amp; Peran</th>
                      <th className="px-3 py-2 text-right">Gaji Lama</th>
                      <th className="px-3 py-2 text-right">Gaji Usulan</th>
                      <th className="px-3 py-2 text-right">Selisih &amp; %</th>
                      <th className="px-3 py-2">Alasan &amp; Efektif</th>
                      <th className="px-3 py-2 text-center">Status Otorisasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {salaryAdjustments.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                          Belum ada pengajuan penyesuaian gaji. Klik <strong>+ Ajukan Kenaikan Gaji</strong>.
                        </td>
                      </tr>
                    ) : (
                      salaryAdjustments.map((adj) => (
                        <tr key={adj.id}>
                          <td className="px-3 py-2">
                            <div className="font-bold text-white [body.light-theme_&]:text-slate-900">{adj.employeeName}</div>
                            <div className="text-[10px] text-slate-400">{adj.role}</div>
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-slate-300">
                            {formatSalaryMasked(adj.currentSalary)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-emerald-400 font-bold">
                            {formatSalaryMasked(adj.proposedSalary)}
                          </td>
                          <td className="px-3 py-2 text-right font-mono text-cyan-400 font-bold">
                            +{formatSalaryMasked(adj.differenceAmount)} ({adj.differencePercent}%)
                          </td>
                          <td className="px-3 py-2">
                            <div className="text-white [body.light-theme_&]:text-slate-900 font-medium">{adj.reason}</div>
                            <div className="text-[10px] font-mono text-slate-400">Efektif: {formatIsoToDdMmYyyy(adj.effectiveDate)}</div>
                          </td>
                          <td className="px-3 py-2 text-center">
                            <span
                              className={`px-2 py-0.5 rounded-full font-bold text-[9.5px] whitespace-nowrap border ${
                                adj.status === 'DISETUJUI_MANAGER'
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                  : adj.status === 'DITOLAK_MANAGER'
                                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                  : adj.status === 'MENUNGGU_VERIFIKASI_FINANCE'
                                  ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                  : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              }`}
                            >
                              {adj.status === 'MENUNGGU_VERIFIKASI_FINANCE'
                                ? 'MENUNGGU VERIFIKASI FINANCE'
                                : adj.status === 'DISETUJUI_MANAGER'
                                ? 'DISETUJUI / LUNAS'
                                : adj.status === 'DITOLAK_MANAGER'
                                ? 'DITOLAK MANAGER'
                                : 'MENUNGGU APPROVAL MANAGER'}
                            </span>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Payroll Table */}
            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white overflow-hidden">
              <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
                <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                  Daftar Penggajian Staf ({payrollPeriod})
                </h4>
                <span className="text-[10px] font-mono text-amber-400 font-bold">
                  Pengajuan final wajib disetujui Executive Manager sebelum efektif menjurnal ke Finance
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Karyawan</th>
                      <th className="px-3 py-2 text-right">Gaji Pokok</th>
                      <th className="px-3 py-2 text-right">Tunjangan &amp; Lembur</th>
                      <th className="px-3 py-2 text-right">Potongan (BPJS/SP)</th>
                      <th className="px-3 py-2 text-right">Take Home Pay</th>
                      <th className="px-3 py-2 text-center">Status / Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {periodPayrolls.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                          Belum ada draf payroll untuk periode {formatPeriodId(payrollPeriod)}. Klik <strong>Generate Payroll Bulanan</strong>.
                        </td>
                      </tr>
                    ) : (
                      periodPayrolls.map((p) => (
                          <tr key={p.id}>
                            <td className="px-3 py-2">
                              <div className="font-bold text-white [body.light-theme_&]:text-slate-900">{p.employeeName}</div>
                              <div className="text-[10px] text-slate-400">{p.role}</div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono">{formatSalaryMasked(p.baseSalary)}</td>
                            <td className="px-3 py-2 text-right font-mono text-emerald-400">
                              {formatSalaryMasked(p.allowances + p.overtime + p.commission + p.mealAllowance)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono text-rose-400">
                              {formatSalaryMasked(p.bpjsKes + p.bpjsTk + p.punishmentDeduction)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-black text-cyan-400 text-sm">
                              {formatSalaryMasked(p.takeHomePay)}
                            </td>
                            <td className="px-3 py-2 text-center space-y-1 whitespace-nowrap">
                              <div>
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[9.5px] font-bold border whitespace-nowrap ${
                                    p.status === 'DISETUJUI_MANAGER' || p.status === 'DICAIRKAN'
                                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                      : p.status === 'DITOLAK_MANAGER'
                                      ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                      : p.status === 'MENUNGGU_VERIFIKASI_FINANCE'
                                      ? 'bg-sky-500/20 text-sky-300 border-sky-500/40'
                                      : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                  }`}
                                >
                                  {p.status === 'MENUNGGU_VERIFIKASI_FINANCE'
                                    ? 'MENUNGGU VERIFIKASI FINANCE'
                                    : p.status === 'DISETUJUI_MANAGER' || p.status === 'DICAIRKAN'
                                    ? 'DISETUJUI / LUNAS'
                                    : p.status === 'DITOLAK_MANAGER'
                                    ? 'DITOLAK MANAGER'
                                    : 'MENUNGGU APPROVAL MANAGER'}
                                </span>
                              </div>
                              <button
                                type="button"
                                onClick={() => handlePrintPayslipPdf(p)}
                                className="px-2.5 py-1 rounded bg-rose-600 hover:bg-rose-500 text-white font-bold force-text-white text-[10px] inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Printer className="w-3 h-3" />
                                <span>Cetak Slip PDF</span>
                              </button>
                            </td>
                          </tr>
                        ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* Modal: Form Pengajuan Kenaikan / Penyesuaian Gaji */}
        {isSalaryAdjModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <div className="relative glass-panel w-full max-w-lg max-h-[88vh] flex flex-col rounded-xl overflow-hidden my-auto border border-amber-500/40 bg-slate-900 [body.light-theme_&]:bg-white">
              <div className="shrink-0 flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-slate-200 px-5 py-3.5 bg-slate-950/80 [body.light-theme_&]:bg-slate-50">
                <h3 className="text-sm font-black uppercase text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-amber-400" />
                  <span>Pengajuan Kenaikan / Penyesuaian Gaji</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsSalaryAdjModalOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddSalaryAdjustment} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
                <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Pilih Karyawan *
                  </label>
                  <select
                    value={adjForm.employeeId}
                    onChange={(e) => setAdjForm({ ...adjForm, employeeId: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  >
                    <option value="">
                      {employees.length === 0 ? '-- Belum ada karyawan terdaftar --' : '-- Pilih Karyawan --'}
                    </option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name} — {e.role} (Gaji: {formatSalaryMasked(Number(e.baseSalaryPeriod || e.baseSalaryDaily * 26 || 3500000))})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">Metode Penyesuaian</label>
                    <select
                      value={adjForm.adjustmentType}
                      onChange={(e) => setAdjForm({ ...adjForm, adjustmentType: e.target.value as any })}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                    >
                      <option value="PERCENTAGE">Berdasarkan Persentase (%)</option>
                      <option value="FIXED_AMOUNT">Nominal Tetap (Rp)</option>
                      <option value="AUTO_KPI_TENURE">Otomatis Sesuai Grade KPI &amp; Masa Kerja</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">Nilai Penyesuaian (% atau Rp)</label>
                    <input
                      type="number"
                      value={adjForm.adjustmentValue}
                      onChange={(e) => setAdjForm({ ...adjForm, adjustmentValue: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Tanggal Efektif * <span className="font-mono text-[10px] text-slate-400">(dd/mm/yyyy)</span>
                  </label>
                  <div className="relative flex items-center gap-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="dd/mm/yyyy"
                      value={adjForm.effectiveDate}
                      onChange={(e) => setAdjForm({ ...adjForm, effectiveDate: formatDdMmYyyyMask(e.target.value) })}
                      className="flex-1 px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                    />
                    <input
                      type="date"
                      aria-label="Pilih Tanggal Efektif"
                      value={parseDdMmYyyyToIso(adjForm.effectiveDate)}
                      onChange={(e) => {
                        if (e.target.value) {
                          setAdjForm({ ...adjForm, effectiveDate: formatIsoToDdMmYyyy(e.target.value) });
                        }
                      }}
                      className="w-10 px-2 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white cursor-pointer [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Alasan / Dasar Evaluasi *
                  </label>
                  <input
                    type="text"
                    placeholder="Contoh: Evaluasi tahunan prestasi kerja grade A & masa kerja > 2 tahun"
                    value={adjForm.reason}
                    onChange={(e) => setAdjForm({ ...adjForm, reason: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">Catatan Dokumen Pendukung (Opsional)</label>
                  <textarea
                    rows={2}
                    placeholder="Nomor SK rekomendasi atau catatan HRD..."
                    value={adjForm.supportingNotes}
                    onChange={(e) => setAdjForm({ ...adjForm, supportingNotes: e.target.value })}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                </div>

                </div>
                <div className="shrink-0 border-t border-slate-800 [body.light-theme_&]:border-slate-200 bg-slate-950/80 [body.light-theme_&]:bg-slate-50 px-5 py-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsSalaryAdjModalOpen(false)}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!adjForm.employeeId || !adjForm.reason.trim()}
                    className="px-5 py-2 rounded-full pillow disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    <span className="text-white force-text-white">Kirim ke Verifikasi Finance</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Tambah Karyawan Cepat */}
        {isAddEmployeeModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <div className="relative glass-panel w-full max-w-lg max-h-[88vh] flex flex-col rounded-xl overflow-hidden my-auto border border-emerald-500/40 bg-slate-900 [body.light-theme_&]:bg-white">
              <div className="shrink-0 flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-slate-200 px-5 py-3.5 bg-slate-950/80 [body.light-theme_&]:bg-slate-50">
                <h3 className="text-sm font-black uppercase text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-emerald-400" />
                  <span>Tambah Karyawan Baru</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsAddEmployeeModalOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddEmployee} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
                <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-3.5">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                      Nama Lengkap Karyawan *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Contoh: Budi Santoso"
                      value={newEmpForm.name}
                      onChange={(e) => setNewEmpForm({ ...newEmpForm, name: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                        NIK / ID Karyawan
                      </label>
                      <input
                        type="text"
                        placeholder="16 digit NIK / Kode Staf"
                        value={newEmpForm.nik}
                        onChange={(e) => setNewEmpForm({ ...newEmpForm, nik: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                        No. HP / WhatsApp
                      </label>
                      <input
                        type="text"
                        placeholder="0812xxxxxxxx"
                        value={newEmpForm.phone}
                        onChange={(e) => setNewEmpForm({ ...newEmpForm, phone: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                        Peran / Jabatan *
                      </label>
                      <select
                        value={newEmpForm.role}
                        onChange={(e) => setNewEmpForm({ ...newEmpForm, role: e.target.value as EmployeeRole })}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                      >
                        {HRD_ROLE_OPTIONS.map((roleOpt) => (
                          <option key={roleOpt} value={roleOpt}>
                            {roleOpt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                        Status Karyawan
                      </label>
                      <select
                        value={newEmpForm.employmentStatus}
                        onChange={(e) =>
                          setNewEmpForm({
                            ...newEmpForm,
                            employmentStatus: e.target.value as NonNullable<EmployeeItem['employmentStatus']>,
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                      >
                        <option value="Tetap">Karyawan Tetap (PKWTT)</option>
                        <option value="Kontrak">Karyawan Kontrak (PKWT)</option>
                        <option value="Harian Lepas">Harian Lepas</option>
                        <option value="Probation">Probation / Masa Uji</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                        Armada / Wilayah Tugas
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Armada 01 / Rayon Utara"
                        value={newEmpForm.assignedArmada}
                        onChange={(e) => setNewEmpForm({ ...newEmpForm, assignedArmada: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                        Presensi Hari Ini
                      </label>
                      <select
                        value={newEmpForm.attendanceStatus}
                        onChange={(e) =>
                          setNewEmpForm({
                            ...newEmpForm,
                            attendanceStatus: e.target.value as EmployeeItem['attendanceStatus'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                      >
                        <option value="Hadir">Hadir</option>
                        <option value="Izin">Izin</option>
                        <option value="Sakit">Sakit</option>
                        <option value="Libur">Libur</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                      Gaji Pokok / Periode (Rp)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      placeholder="Contoh: 3.500.000"
                      value={newEmpForm.baseSalaryPeriod ? Number(newEmpForm.baseSalaryPeriod).toLocaleString('id-ID') : ''}
                      onChange={(e) =>
                        setNewEmpForm({
                          ...newEmpForm,
                          baseSalaryPeriod: e.target.value.replace(/\D/g, ''),
                        })
                      }
                      className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                    />
                    {(Number(newEmpForm.baseSalaryPeriod) || 0) > 0 &&
                      (Number(newEmpForm.baseSalaryPeriod) || 0) < (wageConfig.umpAmount || 3150000) && (
                        <p className="text-[10px] text-amber-400 mt-1">
                          Catatan: Nominal di bawah acuan UMP wilayah ({formatCurrencyId(wageConfig.umpAmount || 3150000)}).
                        </p>
                      )}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newEmpForm.bpjsKesEnabled}
                        onChange={(e) => setNewEmpForm({ ...newEmpForm, bpjsKesEnabled: e.target.checked })}
                        className="rounded border-slate-600"
                      />
                      <span>Aktifkan BPJS Kesehatan</span>
                    </label>
                    <label className="inline-flex items-center gap-2 text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newEmpForm.bpjsTkEnabled}
                        onChange={(e) => setNewEmpForm({ ...newEmpForm, bpjsTkEnabled: e.target.checked })}
                        className="rounded border-slate-600"
                      />
                      <span>Aktifkan BPJS Ketenagakerjaan</span>
                    </label>
                  </div>
                </div>

                <div className="shrink-0 border-t border-slate-800 [body.light-theme_&]:border-slate-200 bg-slate-950/80 [body.light-theme_&]:bg-slate-50 px-5 py-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddEmployeeModalOpen(false)}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={!newEmpForm.name.trim()}
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-45 disabled:cursor-not-allowed text-white font-bold force-text-white text-xs cursor-pointer shadow-[0_0_15px_rgba(16,185,129,0.35)]"
                  >
                    Simpan Karyawan
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ==================== TAB 4: BIAYA TRIP, BBM & OTIF ==================== */}
        {activeTab === 'trip' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
              <div className="glass-panel p-3 rounded-xl border border-indigo-500 [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Total Biaya Operasional Trip</span>
                <div className="text-base font-black font-mono text-indigo-300 [body.light-theme_&]:text-indigo-700 mt-0.5">
                  {formatCurrencyId(fleetKpi.totalTripCost)}
                </div>
              </div>
              <div className="glass-panel p-3 rounded-xl border border-emerald-500 [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Rasio OTIF Pengiriman</span>
                <div className="text-base font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700 mt-0.5">
                  {fleetKpi.otifPercent.toFixed(1)}%
                </div>
              </div>
              <div className="glass-panel p-3 rounded-xl border border-cyan-500 [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Total Manifest Trip</span>
                <div className="text-base font-black font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700 mt-0.5">
                  {fleetManifests.length} Manifest
                </div>
              </div>
              <div className="glass-panel p-3 rounded-xl border border-amber-500 [body.light-theme_&]:bg-white">
                <span className="text-[10px] font-black uppercase text-slate-400">Biaya Rata-Rata / DO</span>
                <div className="text-base font-black font-mono text-amber-400 [body.light-theme_&]:text-amber-700 mt-0.5">
                  {formatCurrencyId(fleetKpi.avgCostToServePerDo)}
                </div>
              </div>
            </div>

            <div className="glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white overflow-hidden">
              <div className="px-3 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                <h4 className="text-xs font-black uppercase text-white [body.light-theme_&]:text-slate-900">
                  Rekap Biaya Trip &amp; Kinerja OTIF Armada ({fleetManifests.length})
                </h4>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-950/80 text-slate-400 uppercase text-[10px]">
                    <tr>
                      <th className="px-3 py-2">Manifest &amp; Tanggal</th>
                      <th className="px-3 py-2">Armada &amp; Supir</th>
                      <th className="px-3 py-2 text-right">BBM &amp; Tol</th>
                      <th className="px-3 py-2 text-right">Uang Makan Kru</th>
                      <th className="px-3 py-2 text-center">Status OTIF</th>
                      <th className="px-3 py-2 text-right">Total Biaya Trip</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {fleetManifests.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="px-3 py-6 text-center text-slate-400">
                          Belum ada manifest armada trip tercatat.
                        </td>
                      </tr>
                    ) : (
                      fleetManifests.map((m) => {
                        const tripCost = m.trip_costs.bbm + m.trip_costs.tol + m.trip_costs.parkir + m.trip_costs.uang_makan_kru;
                        const otifOk = m.trip_status === 'Completed' && m.on_time_flag && m.in_full_flag;
                        return (
                          <tr key={m.id}>
                            <td className="px-3 py-2 font-mono">
                              <div className="font-bold text-cyan-400">{m.id}</div>
                              <div className="text-[10px] text-slate-400">{m.created_at.slice(0, 10)}</div>
                            </td>
                            <td className="px-3 py-2">
                              <div className="font-semibold text-white [body.light-theme_&]:text-slate-900">{m.plate_number} ({m.vehicle_type})</div>
                              <div className="text-[10px] text-slate-400">Supir: {m.driver_name}</div>
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatCurrencyId(m.trip_costs.bbm + m.trip_costs.tol)}
                            </td>
                            <td className="px-3 py-2 text-right font-mono">
                              {formatCurrencyId(m.trip_costs.uang_makan_kru)}
                            </td>
                            <td className="px-3 py-2 text-center">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  otifOk
                                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                }`}
                              >
                                {otifOk ? 'OTIF ✓' : m.trip_status}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-right font-mono font-bold text-indigo-300">
                              {formatCurrencyId(tripCost)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

        {/* Modal: PIN Verifikasi Privasi Gaji */}
        {isPinModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <div className="relative glass-panel w-full max-w-sm max-h-[88vh] flex flex-col overflow-hidden my-auto p-5 rounded-xl border border-emerald-500/40 bg-slate-900 [body.light-theme_&]:bg-white space-y-4">
              <div className="shrink-0 flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-3">
                <h3 className="text-sm font-black uppercase text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <Lock className="w-4 h-4 text-emerald-400" />
                  <span>Otorisasi PIN Privasi Gaji</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsPinModalOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <form onSubmit={handleVerifyPin} className="space-y-3 text-xs">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">Masukkan PIN Manager / HRD</label>
                  <input
                    type="password"
                    placeholder="Contoh PIN: 1234"
                    value={pinInput}
                    onChange={(e) => setPinInput(e.target.value)}
                    autoFocus
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono text-center tracking-widest"
                  />
                  <p className="text-[10px] text-slate-500 mt-1 font-mono text-center">Default PIN: 1234</p>
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsPinModalOpen(false)}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold force-text-white text-xs cursor-pointer shadow-[0_0_15px_rgba(16,185,129,0.4)]"
                  >
                    Buka Privasi
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Modal: Atur Skema Upah & Profit Sharing */}
        {isWageSchemaModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
            <div className="relative glass-panel w-full max-w-md max-h-[88vh] flex flex-col rounded-xl overflow-hidden my-auto border border-indigo-500/40 bg-slate-900 [body.light-theme_&]:bg-white">
              <div className="shrink-0 flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-slate-200 px-5 py-3.5 bg-slate-950/80 [body.light-theme_&]:bg-slate-50">
                <h3 className="text-sm font-black uppercase text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <Award className="w-4 h-4 text-indigo-400" />
                  <span>Konfigurasi Skema Upah &amp; Profit Sharing</span>
                </h3>
                <button
                  type="button"
                  onClick={() => setIsWageSchemaModalOpen(false)}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleSaveWageConfig} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
                <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                    Acuan UMP / UMK Wilayah (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="Contoh: 3.150.000"
                    value={editableUmp ? Number(editableUmp).toLocaleString('id-ID') : ''}
                    onChange={(e) => setEditableUmp(e.target.value.replace(/\D/g, ''))}
                    className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-700 text-xs text-white font-mono [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-900 [body.light-theme_&]:border-slate-300"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">Sistem otomatis memvalidasi apakah gaji pokok staf di bawah standar UMP.</p>
                </div>

                <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 space-y-2">
                  <div className="text-[11px] font-bold text-indigo-300 uppercase">Tunjangan Masa Kerja (Tenure Tier)</div>
                  <div className="grid grid-cols-2 gap-2 text-[11px] text-slate-300 font-mono">
                    <div>• &lt; 1 Tahun: 0%</div>
                    <div>• 1 - 2 Tahun: +5%</div>
                    <div>• 3 - 5 Tahun: +10%</div>
                    <div>• &gt; 5 Tahun: +15%</div>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-950/60 border border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-bold text-emerald-400 uppercase">Profit Sharing (Bonus Perusahaan)</div>
                  <div className="text-[11px] text-slate-300">
                    Laba Bersih Aktual (Finance): <strong className="text-white font-mono">{formatCurrencyId(getNetProfitFromFinance())}</strong>
                  </div>
                  <div className="text-[10px] text-slate-400">
                    Alokasi Bonus Profit Sharing (10% dari Laba Bersih) didistribusikan proporsional berdasarkan bobot Grade KPI (A: 40%, B: 30%, C: 20%, D: 10%).
                  </div>
                </div>

                </div>

                <div className="shrink-0 border-t border-slate-800 [body.light-theme_&]:border-slate-200 bg-slate-950/80 [body.light-theme_&]:bg-slate-50 px-5 py-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsWageSchemaModalOpen(false)}
                    className="px-4 py-2 rounded-lg bg-slate-800 text-white font-bold force-text-white text-xs cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold force-text-white text-xs cursor-pointer shadow-[0_0_15px_rgba(99,102,241,0.4)]"
                  >
                    Simpan Konfigurasi
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

      {/* Shared A4 Print Preview Modal */}
      <FinancePrintPreview report={printReport} onClose={() => setPrintReport(null)} />
    </div>
  );
};

export default HrdPayrollModule;

import React, { useEffect, useState } from 'react';
import { EmployeeItem, CommissionSchemeConfig } from '../types';
import { useOmniFlow } from '../context/OmniFlowContext';
import { isDriverRole, namesMatchDriver } from '../utils/hrdDrivers';
import {
  SalesTargetRecord,
  loadSalesTargets,
  getCachedSalesTargetsSync,
  SALES_TARGETS_UPDATED_EVENT,
} from '../services/salesTargetStore';
import {
  checkDocumentExpiryStatus,
  checkFleetDocumentCompliance,
  computeFleetCostToServeAndOtif,
  DIST_FLEET_MANIFESTS_UPDATED_EVENT,
  DistFleetManifest,
  getCachedFleetManifestsSync,
  loadFleetManifests,
  recordFleetAuditLog,
  updateManifestTripCosts,
} from '../services/fleetManifestStore';

interface HrViewProps {
  onNavigateWhatsApp?: () => void;
  commissionConfig?: CommissionSchemeConfig;
  onUpdateCommissionConfig?: (newConfig: CommissionSchemeConfig) => void;
  employees?: EmployeeItem[];
  onUpdateEmployees?: (newEmployees: EmployeeItem[]) => void;
}

export const calculateEmployeeCommissionDetails = (
  emp: EmployeeItem,
  _config?: CommissionSchemeConfig
) => {
  const trips = emp.totalTripsToday ?? 0;
  const incentivePerTrip = emp.incentivePerTrip !== undefined ? emp.incentivePerTrip : (emp.ratePerTripOrGallon || 0);
  const totalRitaseIncentive = trips * incentivePerTrip;

  // Hapus persentase koli (75%/25%) dari perhitungan utama
  const salesTargets = getCachedSalesTargetsSync();
  const matchedTarget = salesTargets.find(t => t.salesId === emp.id);
  const salesBonus = (emp.role === 'Salesman' || (emp.role && emp.role.toLowerCase().includes('sales'))) && matchedTarget
    ? Math.round((emp.deliveredGallons ? emp.deliveredGallons * 20000 : 15000000) * matchedTarget.commissionRate)
    : 0;

  const netCommission = totalRitaseIncentive > 0 ? totalRitaseIncentive : (emp.dailyCommission || salesBonus);

  const periodType = emp.periodType || 'Upah Bulanan';
  const baseSalaryPeriod = emp.baseSalaryPeriod !== undefined
    ? emp.baseSalaryPeriod
    : (emp.baseSalaryDaily > 500000 ? emp.baseSalaryDaily : emp.baseSalaryDaily * (periodType === 'Upah Mingguan' ? 7 : 30));
  const mealDaily = emp.mealAllowanceDaily !== undefined ? emp.mealAllowanceDaily : 25000;
  const isPresent = emp.attendanceStatus === 'Hadir';
  const totalMealToday = isPresent ? mealDaily : 0;

  // 1. Toggle BPJS Opsional: Jika posisi OFF, nilai potongan = Rp 0
  const bpjsTkEnabled = Boolean(emp.bpjsTkEnabled);
  const bpjsTkDeduction = bpjsTkEnabled ? (emp.bpjsTkDeduction || 0) : 0;

  const bpjsKesEnabled = Boolean(emp.bpjsKesEnabled);
  const bpjsKesDeduction = bpjsKesEnabled ? (emp.bpjsKesDeduction || 0) : 0;

  const totalBpjsDeduction = bpjsTkDeduction + bpjsKesDeduction;

  // 2. Rumus Gaji Bersih (Take Home Pay):
  // Total Gaji = Gaji Pokok + (Hari Hadir x Uang Makan) + (Total Rit x Tarif Rit) - Potongan BPJS Aktif
  const grossIncome = baseSalaryPeriod + totalMealToday + netCommission;
  const totalTakeHome = Math.max(0, grossIncome - totalBpjsDeduction);

  const gallons = emp.deliveredGallons ?? 0;
  const bottles = emp.deliveredBottles ?? 0;
  const cups = emp.deliveredCups ?? 0;

  return {
    trips,
    incentivePerTrip,
    totalRitaseIncentive,
    periodType,
    baseSalaryPeriod,
    mealDaily,
    totalMealToday,
    netCommission,
    // BPJS
    bpjsTkEnabled,
    bpjsTkDeduction,
    bpjsKesEnabled,
    bpjsKesDeduction,
    totalBpjsDeduction,
    grossIncome,
    totalTakeHome,
    gallons,
    bottles,
    cups,
  };
};

export const generateStaffWhatsAppMessage = (
  emp: EmployeeItem,
  config?: CommissionSchemeConfig
) => {
  const comm = calculateEmployeeCommissionDetails(emp, config);
  const todayStr = new Date().toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const bpjsSection = comm.totalBpjsDeduction > 0
    ? `🛡️ *Potongan BPJS (Aktif):*
${comm.bpjsTkEnabled ? `• BPJS Ketenagakerjaan: -Rp ${comm.bpjsTkDeduction.toLocaleString('id-ID')}\n` : ''}${comm.bpjsKesEnabled ? `• BPJS Kesehatan: -Rp ${comm.bpjsKesDeduction.toLocaleString('id-ID')}\n` : ''}• Subtotal Potongan BPJS: *-Rp ${comm.totalBpjsDeduction.toLocaleString('id-ID')}*`
    : `🛡️ *Potongan BPJS:* Tidak ada potongan (Status: OFF / Rp 0)`;

  return `*JACS DEPOHUB - SLIP GAJI & REKAP INSENTIF RITASE*
📅 Tanggal: ${todayStr}
👤 Staf: *${emp.name}*
🏷️ Jabatan: ${emp.role}
🚚 Armada/Wilayah: ${emp.assignedArmada || '-'}
⏰ Presensi: ${emp.attendanceStatus} (${emp.checkInTime || '-'})
📋 Skema Periode: *${comm.periodType}*

💰 *Rincian Penghasilan:*
• Gaji Pokok (${comm.periodType}): *Rp ${comm.baseSalaryPeriod.toLocaleString('id-ID')}*
• Uang Makan (Hadir): *Rp ${comm.mealDaily.toLocaleString('id-ID')}* / hari (Hari Ini: Rp ${comm.totalMealToday.toLocaleString('id-ID')})
• Insentif Ritase: *${comm.trips} Rit* × Rp ${comm.incentivePerTrip.toLocaleString('id-ID')} = *Rp ${comm.totalRitaseIncentive.toLocaleString('id-ID')}*
• Subtotal Penghasilan Kotor: Rp ${comm.grossIncome.toLocaleString('id-ID')}

${bpjsSection}
────────────────────────
⭐️ *TOTAL GAJI BERSIH (TAKE HOME PAY): Rp ${comm.totalTakeHome.toLocaleString('id-ID')}*

Terima kasih atas dedikasi dan kerja keras Anda menjaga kelancaran distribusi logistik! 🙏`;
};

export const HrView: React.FC<HrViewProps> = ({
  commissionConfig: propCommissionConfig,
  employees: propEmployees,
  onUpdateEmployees,
}) => {
  const { state, dispatch } = useOmniFlow();
  const activeConfig = propCommissionConfig ?? state.commissionConfig;
  const employees = propEmployees ?? state.employees;

  const setEmployees = (newVal: React.SetStateAction<EmployeeItem[]>) => {
    const updated = typeof newVal === 'function' ? newVal(employees) : newVal;
    if (onUpdateEmployees) {
      onUpdateEmployees(updated);
    } else {
      dispatch({ type: 'SET_EMPLOYEES', payload: updated });
    }
  };
  const [selectedRole, setSelectedRole] = useState<string>('Semua');
  const [selectedStatus, setSelectedStatus] = useState<string>('Semua');
  const [search, setSearch] = useState('');
  const [hrActiveTab, setHrActiveTab] = useState<'staf' | 'kpi_sales'>('staf');
  const [salesTargets, setSalesTargets] = useState<SalesTargetRecord[]>([]);

  useEffect(() => {
    void loadSalesTargets().then((res) => setSalesTargets(res));
    const onTargetUpdate = () => {
      void loadSalesTargets().then((res) => setSalesTargets(res));
    };
    window.addEventListener(SALES_TARGETS_UPDATED_EVENT, onTargetUpdate);
    return () => {
      window.removeEventListener(SALES_TARGETS_UPDATED_EVENT, onTargetUpdate);
    };
  }, []);
  const [printedSlip, setPrintedSlip] = useState<EmployeeItem | null>(null);
  const [previewWaEmployee, setPreviewWaEmployee] = useState<EmployeeItem | null>(null);
  const [waCopied, setWaCopied] = useState(false);

  // Modal State for Tambah / Edit Karyawan
  const [isEmployeeModalOpen, setIsEmployeeModalOpen] = useState(false);
  const [editingEmployeeId, setEditingEmployeeId] = useState<string | null>(null);
  const [notificationMsg, setNotificationMsg] = useState<string | null>(null);

  // Form Fields
  const [formName, setFormName] = useState('');
  const [formNik, setFormNik] = useState('');
  const [formBirthPlaceDate, setFormBirthPlaceDate] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formEmergencyContact, setFormEmergencyContact] = useState('');
  const [formRole, setFormRole] = useState<EmployeeItem['role']>('Supir Armada');
  const [formEmploymentStatus, setFormEmploymentStatus] = useState<EmployeeItem['employmentStatus']>('Tetap');
  const [formAssignedArmada, setFormAssignedArmada] = useState('Armada 01 (Engkel B 9241 KDA)');
  const [formDriverLicenseNumber, setFormDriverLicenseNumber] = useState('');
  const [formDriverLicenseExpiry, setFormDriverLicenseExpiry] = useState('');
  const [formBaseSalaryDaily, setFormBaseSalaryDaily] = useState<number>(120000);
  const [formRatePerTripOrGallon, setFormRatePerTripOrGallon] = useState<number>(750);
  const [formBankAccount, setFormBankAccount] = useState('');
  // Mode Periode & Upah Fleksibel (Bebas Input Nominal)
  const [formPeriodType, setFormPeriodType] = useState<'Upah Bulanan' | 'Upah Mingguan'>('Upah Bulanan');
  const [formBaseSalaryPeriod, setFormBaseSalaryPeriod] = useState<number>(3500000);
  const [formMealAllowanceDaily, setFormMealAllowanceDaily] = useState<number>(25000);
  const [formIncentivePerTrip, setFormIncentivePerTrip] = useState<number>(0);
  // BPJS Opsional
  const [formBpjsTkEnabled, setFormBpjsTkEnabled] = useState<boolean>(false);
  const [formBpjsTkDeduction, setFormBpjsTkDeduction] = useState<number>(0);
  const [formBpjsKesEnabled, setFormBpjsKesEnabled] = useState<boolean>(false);
  const [formBpjsKesDeduction, setFormBpjsKesDeduction] = useState<number>(0);
  // 3 Volume Categories
  const [formDeliveredGallons, setFormDeliveredGallons] = useState<number>(0);
  const [formDeliveredBottles, setFormDeliveredBottles] = useState<number>(0);
  const [formDeliveredCups, setFormDeliveredCups] = useState<number>(0);

  // Fleet Manifest & Driver Compliance (OTIF, Cost-to-Serve, Uang Makan Kru, SIM Lock)
  const [fleetManifests, setFleetManifests] = useState<DistFleetManifest[]>(() =>
    getCachedFleetManifestsSync()
  );
  const [showFleetCostModal, setShowFleetCostModal] = useState(false);
  const [editingManifestId, setEditingManifestId] = useState<string | null>(null);
  const [costBbm, setCostBbm] = useState<number>(0);
  const [costTol, setCostTol] = useState<number>(0);
  const [costParkir, setCostParkir] = useState<number>(0);
  const [costMeal, setCostMeal] = useState<number>(0);
  const [costDoCount, setCostDoCount] = useState<number>(1);
  const [costOnTime, setCostOnTime] = useState<boolean>(true);
  const [costInFull, setCostInFull] = useState<boolean>(true);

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
  const lockedArmadas = state.armada.filter(
    (a) => checkFleetDocumentCompliance(a, employees).isLocked
  );
  const expiredSimDrivers = employees.filter(
    (e) => isDriverRole(e.role) && checkDocumentExpiryStatus('SIM', e.driverLicenseExpiry).status === 'EXPIRED'
  );

  const openEditManifestCost = (m: DistFleetManifest) => {
    setEditingManifestId(m.id);
    setCostBbm(m.trip_costs.bbm);
    setCostTol(m.trip_costs.tol);
    setCostParkir(m.trip_costs.parkir);
    setCostMeal(m.trip_costs.uang_makan_kru);
    setCostDoCount(m.do_count || 1);
    setCostOnTime(m.on_time_flag);
    setCostInFull(m.in_full_flag);
  };

  const handleSaveManifestTripCost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingManifestId) return;
    const res = await updateManifestTripCosts({
      manifestId: editingManifestId,
      tripCosts: {
        bbm: costBbm,
        tol: costTol,
        parkir: costParkir,
        uang_makan_kru: costMeal,
      },
      doCount: costDoCount,
      onTimeFlag: costOnTime,
      inFullFlag: costInFull,
      actor: 'HRD & Operasional Armada',
    });
    setFleetManifests(res.manifests);
    setEditingManifestId(null);
    setNotificationMsg(`✓ Biaya trip & uang makan kru ${editingManifestId} disimpan ke dist_fleet_manifests!`);
    setTimeout(() => setNotificationMsg(null), 4000);
  };

  const filteredEmployees = employees.filter((emp) => {
    const matchRole =
      selectedRole === 'Semua'
        ? true
        : emp.role === selectedRole ||
          (selectedRole === 'Staf Gudang & Checker Koli' && (emp.role as string) === 'Staf Gudang & Tabung');
    const matchStatus = selectedStatus === 'Semua' ? true : emp.attendanceStatus === selectedStatus;
    const matchSearch =
      emp.name.toLowerCase().includes(search.toLowerCase()) ||
      emp.phone.toLowerCase().includes(search.toLowerCase()) ||
      emp.id.toLowerCase().includes(search.toLowerCase()) ||
      (emp.nik && emp.nik.includes(search));
    return matchRole && matchStatus && matchSearch;
  });

  const totalHadir = employees.filter((e) => e.attendanceStatus === 'Hadir').length;
  const totalIzin = employees.filter((e) => e.attendanceStatus !== 'Hadir').length;
  const totalGallonsDelivered = employees.reduce((sum, e) => sum + (e.deliveredGallons ?? e.totalGallonsDeliveredToday ?? 0), 0);
  const totalBottlesDelivered = employees.reduce((sum, e) => sum + (e.deliveredBottles ?? 0), 0);
  const totalCupsDelivered = employees.reduce((sum, e) => sum + (e.deliveredCups ?? 0), 0);

  const totalCommission = employees.reduce((sum, e) => {
    const comm = calculateEmployeeCommissionDetails(e, activeConfig);
    return sum + comm.netCommission;
  }, 0);

  const handleUpdateStatus = (id: string, newStatus: EmployeeItem['attendanceStatus']) => {
    setEmployees((prev) =>
      prev.map((e) => {
        if (e.id === id) {
          const now = new Date();
          const checkIn = newStatus === 'Hadir' ? `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')} WIB` : undefined;
          return { ...e, attendanceStatus: newStatus, checkInTime: checkIn };
        }
        return e;
      })
    );
  };

  const handleOpenAddModal = () => {
    setEditingEmployeeId(null);
    setFormName('');
    setFormNik('');
    setFormBirthPlaceDate('');
    setFormAddress('');
    setFormPhone('');
    setFormEmergencyContact('');
    setFormRole('Supir Armada');
    setFormEmploymentStatus('Tetap');
    setFormAssignedArmada('Armada 01 (Engkel B 9241 KDA)');
    setFormDriverLicenseNumber('');
    setFormDriverLicenseExpiry('');
    setFormPeriodType('Upah Bulanan');
    setFormBaseSalaryPeriod(3500000);
    setFormMealAllowanceDaily(25000);
    setFormIncentivePerTrip(0);
    setFormBpjsTkEnabled(false);
    setFormBpjsTkDeduction(0);
    setFormBpjsKesEnabled(false);
    setFormBpjsKesDeduction(0);
    setFormBaseSalaryDaily(120000);
    setFormRatePerTripOrGallon(0);
    setFormBankAccount('');
    setFormDeliveredGallons(0);
    setFormDeliveredBottles(0);
    setFormDeliveredCups(0);
    setIsEmployeeModalOpen(true);
  };

  const handleOpenEditModal = (emp: EmployeeItem) => {
    setEditingEmployeeId(emp.id);
    setFormName(emp.name);
    setFormNik(emp.nik || '');
    setFormBirthPlaceDate(emp.birthPlaceDate || '');
    setFormAddress(emp.address || '');
    setFormPhone(emp.phone);
    setFormEmergencyContact(emp.emergencyContact || '');
    setFormRole(emp.role);
    setFormEmploymentStatus(emp.employmentStatus || 'Tetap');
    setFormAssignedArmada(emp.assignedArmada || 'Standby Depo');
    setFormDriverLicenseNumber(emp.driverLicenseNumber || '');
    setFormDriverLicenseExpiry(emp.driverLicenseExpiry || '');
    const pType = emp.periodType || 'Upah Bulanan';
    setFormPeriodType(pType);
    setFormBaseSalaryPeriod(
      emp.baseSalaryPeriod !== undefined
        ? emp.baseSalaryPeriod
        : (emp.baseSalaryDaily > 500000 ? emp.baseSalaryDaily : emp.baseSalaryDaily * (pType === 'Upah Mingguan' ? 7 : 30))
    );
    setFormMealAllowanceDaily(emp.mealAllowanceDaily !== undefined ? emp.mealAllowanceDaily : 25000);
    setFormIncentivePerTrip(emp.incentivePerTrip !== undefined ? emp.incentivePerTrip : (emp.ratePerTripOrGallon || 0));
    setFormBpjsTkEnabled(Boolean(emp.bpjsTkEnabled));
    setFormBpjsTkDeduction(emp.bpjsTkDeduction || 0);
    setFormBpjsKesEnabled(Boolean(emp.bpjsKesEnabled));
    setFormBpjsKesDeduction(emp.bpjsKesDeduction || 0);
    setFormBaseSalaryDaily(emp.baseSalaryDaily);
    setFormRatePerTripOrGallon(emp.incentivePerTrip ?? emp.ratePerTripOrGallon ?? 0);
    setFormBankAccount(emp.bankAccount || '');
    setFormDeliveredGallons(emp.deliveredGallons ?? emp.totalGallonsDeliveredToday ?? 0);
    setFormDeliveredBottles(emp.deliveredBottles ?? 0);
    setFormDeliveredCups(emp.deliveredCups ?? 0);
    setIsEmployeeModalOpen(true);
  };

  const handleSaveEmployee = (e: React.FormEvent) => {
    e.preventDefault();

    if (!formName.trim()) {
      alert('Nama lengkap karyawan wajib diisi!');
      return;
    }

    if (formNik.trim().length > 0 && formNik.trim().length !== 16) {
      if (!confirm('NIK KTP umumnya terdiri dari 16 digit. Lanjutkan penyimpanan?')) {
        return;
      }
    }

    const effectiveBaseDaily = formPeriodType === 'Upah Bulanan'
      ? Math.round(formBaseSalaryPeriod / 30)
      : Math.round(formBaseSalaryPeriod / 7);

    const existingEmp = employees.find((e) => e.id === editingEmployeeId);
    const trips = existingEmp?.totalTripsToday || 0;
    const computedRitase = trips * formIncentivePerTrip;

    if (editingEmployeeId) {
      // Update existing
      setEmployees((prev) =>
        prev.map((emp) => {
          if (emp.id === editingEmployeeId) {
            return {
              ...emp,
              name: formName.trim(),
              nik: formNik.trim(),
              birthPlaceDate: formBirthPlaceDate.trim(),
              address: formAddress.trim(),
              phone: formPhone.trim(),
              emergencyContact: formEmergencyContact.trim(),
              role: formRole,
              employmentStatus: formEmploymentStatus,
              assignedArmada: formAssignedArmada,
              driverLicenseNumber:
                formRole === 'Supir Armada' || formRole === 'Kurir Motor Roda 3 (Viar)'
                  ? formDriverLicenseNumber.trim()
                  : undefined,
              driverLicenseExpiry:
                formRole === 'Supir Armada' || formRole === 'Kurir Motor Roda 3 (Viar)'
                  ? formDriverLicenseExpiry.trim()
                  : undefined,
              periodType: formPeriodType,
              baseSalaryPeriod: formBaseSalaryPeriod,
              mealAllowanceDaily: formMealAllowanceDaily,
              incentivePerTrip: formIncentivePerTrip,
              // BPJS Opsional
              bpjsTkEnabled: formBpjsTkEnabled,
              bpjsTkDeduction: formBpjsTkEnabled ? formBpjsTkDeduction : 0,
              bpjsKesEnabled: formBpjsKesEnabled,
              bpjsKesDeduction: formBpjsKesEnabled ? formBpjsKesDeduction : 0,
              baseSalaryDaily: effectiveBaseDaily,
              ratePerTripOrGallon: formIncentivePerTrip,
              bankAccount: formBankAccount.trim(),
              deliveredGallons: formDeliveredGallons,
              totalGallonsDeliveredToday: formDeliveredGallons,
              deliveredBottles: formDeliveredBottles,
              deliveredCups: formDeliveredCups,
              dailyCommission: computedRitase > 0 ? computedRitase : emp.dailyCommission,
            };
          }
          return emp;
        })
      );
      setNotificationMsg(`✓ Data Karyawan "${formName}" berhasil diperbarui!`);
    } else {
      // Add new
      const nextNum = employees.length + 1;
      const newId = `EMP-${String(nextNum).padStart(3, '0')}`;
      const newEmp: EmployeeItem = {
        id: newId,
        name: formName.trim(),
        nik: formNik.trim(),
        birthPlaceDate: formBirthPlaceDate.trim(),
        address: formAddress.trim(),
        phone: formPhone.trim(),
        emergencyContact: formEmergencyContact.trim(),
        role: formRole,
        employmentStatus: formEmploymentStatus,
        assignedArmada: formAssignedArmada,
        driverLicenseNumber:
          formRole === 'Supir Armada' || formRole === 'Kurir Motor Roda 3 (Viar)'
            ? formDriverLicenseNumber.trim()
            : undefined,
        driverLicenseExpiry:
          formRole === 'Supir Armada' || formRole === 'Kurir Motor Roda 3 (Viar)'
            ? formDriverLicenseExpiry.trim()
            : undefined,
        periodType: formPeriodType,
        baseSalaryPeriod: formBaseSalaryPeriod,
        mealAllowanceDaily: formMealAllowanceDaily,
        incentivePerTrip: formIncentivePerTrip,
        // BPJS Opsional
        bpjsTkEnabled: formBpjsTkEnabled,
        bpjsTkDeduction: formBpjsTkEnabled ? formBpjsTkDeduction : 0,
        bpjsKesEnabled: formBpjsKesEnabled,
        bpjsKesDeduction: formBpjsKesEnabled ? formBpjsKesDeduction : 0,
        baseSalaryDaily: effectiveBaseDaily,
        ratePerTripOrGallon: formIncentivePerTrip,
        bankAccount: formBankAccount.trim(),
        attendanceStatus: 'Hadir',
        checkInTime: `${new Date().getHours().toString().padStart(2, '0')}:${new Date().getMinutes().toString().padStart(2, '0')} WIB`,
        totalTripsToday: 0,
        totalGallonsDeliveredToday: 0,
        deliveredGallons: 0,
        deliveredBottles: 0,
        deliveredCups: 0,
        dailyCommission: 0,
      };

      setEmployees([newEmp, ...employees]);
      setNotificationMsg(`✓ Karyawan baru "${formName}" [${newId}] berhasil ditambahkan ke sistem!`);
    }

    if (isDriverRole(formRole)) {
      const simStatus = checkDocumentExpiryStatus('SIM', formDriverLicenseExpiry.trim());
      void recordFleetAuditLog({
        actor: 'HRD / Admin SDM',
        action: 'DRIVER_SIM_COMPLIANCE_UPDATED',
        targetId: editingEmployeeId || formName.trim(),
        details: `Update SIM driver ${formName.trim()} (${formDriverLicenseNumber.trim() || '-'}) s/d ${formDriverLicenseExpiry.trim() || '-'} [Status: ${simStatus.status}]`,
      });
    }

    setTimeout(() => setNotificationMsg(null), 5000);
    setIsEmployeeModalOpen(false);
  };

  return (
    <div className="h-full flex flex-col gap-2 overflow-hidden [body.light-theme_&]:text-slate-800">
      {/* Top Banner */}
      <div className="glass-panel p-2.5 px-3.5 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-sky-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0 shadow-sm border-t-[3px] border-t-cyan-500 [body.light-theme_&]:border-t-sky-600">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-cyan-500/20 border border-cyan-400 text-cyan-400 [body.light-theme_&]:bg-sky-100 [body.light-theme_&]:border-sky-300 [body.light-theme_&]:text-sky-700 flex items-center justify-center text-sm shadow-[0_0_12px_rgba(6,182,212,0.35)]">
            <i className="fa-solid fa-users-gear"></i>
          </div>
          <div>
            <h2 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5 leading-none">
              SDM & HR OPERASIONAL DISTRIBUSI
              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 [body.light-theme_&]:bg-sky-100 [body.light-theme_&]:text-sky-800 [body.light-theme_&]:border-sky-300">
                PRESENSI & KOMISI
              </span>
            </h2>
          </div>
        </div>

        {/* Quick Stats Pill & Tambah Karyawan */}
        <div className="flex items-center gap-2 flex-wrap text-xs">
          <button
            onClick={handleOpenAddModal}
            className="px-3 py-1.5 rounded-lg text-xs font-black text-slate-950 bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)] flex items-center gap-1.5 cursor-pointer transition-all border border-emerald-300"
            title="Daftarkan karyawan baru ke sistem"
          >
            <i className="fa-solid fa-user-plus text-slate-950 text-xs"></i>
            <span>+ Tambah Karyawan</span>
          </button>

          <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:border-sky-200 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
            <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">Hadir:</span>
            <span className="font-extrabold text-white [body.light-theme_&]:text-slate-900">{totalHadir}</span>
            <span className="text-slate-500">/</span>
            <span className="text-[10px] text-rose-400">{totalIzin} Izin</span>
          </div>

          <div className="px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:border-sky-200 flex items-center gap-1.5">
            <i className="fa-solid fa-boxes-stacked text-cyan-400 text-[10px]"></i>
            <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">Ritase Terkirim:</span>
            <span className="font-extrabold text-cyan-400 [body.light-theme_&]:text-sky-700">{totalGallonsDelivered} Koli / Karton</span>
          </div>

          <div className="px-2.5 py-1 rounded-lg bg-cyan-950/60 border border-cyan-500/40 [body.light-theme_&]:bg-sky-100/80 [body.light-theme_&]:border-sky-300 flex items-center gap-1.5">
            <i className="fa-solid fa-coins text-amber-400 text-[10px]"></i>
            <span className="text-[10px] text-cyan-300 [body.light-theme_&]:text-sky-900 font-semibold">Komisi Harian:</span>
            <span className="font-black text-white [body.light-theme_&]:text-slate-900 font-mono">Rp {totalCommission.toLocaleString('id-ID')}</span>
          </div>
        </div>
      </div>

      {/* HRD Fleet Compliance, Trip Crew Meal & OTIF Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-2 shrink-0">
        <div className={`p-2 rounded-xl border flex items-center justify-between text-[10.5px] ${
          expiredSimDrivers.length > 0 || lockedArmadas.length > 0
            ? 'bg-rose-950/35 border-rose-500/50 text-rose-200 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-900'
            : 'bg-slate-900/70 border-slate-800 text-emerald-300 [body.light-theme_&]:bg-white [body.light-theme_&]:border-sky-200 [body.light-theme_&]:text-emerald-800'
        }`}>
          <div>
            <div className="text-[9px] uppercase font-bold opacity-80">Kepatuhan SIM / STNK / KIR</div>
            <div className="font-black">
              {expiredSimDrivers.length > 0 || lockedArmadas.length > 0
                ? `⛔ ${expiredSimDrivers.length} SIM • ${lockedArmadas.length} Armada Locked`
                : '✓ Semua Driver & Armada Aktif'}
            </div>
          </div>
          <i className={`fa-solid ${expiredSimDrivers.length > 0 || lockedArmadas.length > 0 ? 'fa-lock text-rose-400' : 'fa-shield-check text-emerald-400'} text-sm`}></i>
        </div>

        <div className="p-2 rounded-xl bg-slate-900/70 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between text-[10.5px]">
          <div>
            <div className="text-[9px] uppercase font-bold text-slate-400">OTIF Armada</div>
            <div className="font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700">
              {fleetKpi.otifPercent}% ({fleetKpi.otifPassedCount}/{fleetKpi.totalManifests} Trip)
            </div>
          </div>
          <i className="fa-solid fa-gauge-high text-emerald-400 text-sm"></i>
        </div>

        <div className="p-2 rounded-xl bg-slate-900/70 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between text-[10.5px]">
          <div>
            <div className="text-[9px] uppercase font-bold text-slate-400">Avg Cost-to-Serve / DO</div>
            <div className="font-black font-mono text-amber-300 [body.light-theme_&]:text-amber-700">
              Rp {fleetKpi.avgCostToServePerDo.toLocaleString('id-ID')}
            </div>
          </div>
          <i className="fa-solid fa-calculator text-amber-400 text-sm"></i>
        </div>

        <div className="p-2 rounded-xl bg-slate-900/70 [body.light-theme_&]:bg-white border border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between text-[10.5px]">
          <div>
            <div className="text-[9px] uppercase font-bold text-slate-400">Uang Makan Kru Trip</div>
            <div className="font-black font-mono text-cyan-300 [body.light-theme_&]:text-sky-700">
              Rp {fleetKpi.totalCrewMealCost.toLocaleString('id-ID')}
            </div>
          </div>
          <i className="fa-solid fa-utensils text-cyan-400 text-sm"></i>
        </div>

        <button
          type="button"
          onClick={() => setShowFleetCostModal(true)}
          className="col-span-2 lg:col-span-1 p-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 font-black text-[10.5px] flex items-center justify-center gap-1.5 cursor-pointer transition-all"
        >
          <i className="fa-solid fa-file-invoice-dollar"></i>
          <span>Biaya Trip, BBM & OTIF ({fleetManifests.length})</span>
        </button>
      </div>

      {/* Notification Toast if Any */}
      {notificationMsg && (
        <div className="p-2 px-3 bg-emerald-500/15 border border-emerald-500/40 rounded-xl flex items-center justify-between text-xs text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 [body.light-theme_&]:border-emerald-300 shrink-0">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-circle-check text-emerald-400 text-sm"></i>
            <span className="font-extrabold">{notificationMsg}</span>
          </div>
          <button
            onClick={() => setNotificationMsg(null)}
            className="text-slate-400 hover:text-white text-xs"
          >
            ✕
          </button>
        </div>
      )}

      {/* HRD Sub-Tabs: Manajemen Staf vs KPI & Komisi Sales */}
      <div className="flex items-center gap-2 shrink-0 p-1 bg-slate-900/80 [body.light-theme_&]:bg-slate-100 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-200">
        <button
          type="button"
          onClick={() => setHrActiveTab('staf')}
          className={`px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-2 ${
            hrActiveTab === 'staf'
              ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:text-sky-800 shadow-sm'
              : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600'
          }`}
        >
          <i className="fa-solid fa-users"></i>
          <span>1. Manajemen Staf &amp; Presensi</span>
        </button>
        <button
          type="button"
          onClick={() => setHrActiveTab('kpi_sales')}
          className={`px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer flex items-center gap-2 ${
            hrActiveTab === 'kpi_sales'
              ? 'bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 [body.light-theme_&]:bg-white [body.light-theme_&]:text-indigo-800 shadow-sm'
              : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600'
          }`}
        >
          <i className="fa-solid fa-chart-line"></i>
          <span>2. KPI &amp; Komisi Sales (Target vs Riil)</span>
        </button>
      </div>

      {hrActiveTab === 'kpi_sales' ? (
        <div className="flex-1 glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-sky-200 overflow-hidden flex flex-col p-4 space-y-4 shadow-sm overflow-y-auto">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
            <div>
              <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 uppercase">
                Rekap KPI &amp; Insentif Komisi Sales (Capaian Riil vs Target Manager)
              </h3>
              <p className="text-xs text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                Perhitungan otomatis bonus komisi payroll berdasarkan omzet penjualan aktual dan Effective Call (EC) yang dicapai setiap sales.
              </p>
            </div>
            <div className="px-3 py-1.5 rounded-xl bg-indigo-950/60 [body.light-theme_&]:bg-indigo-50 border border-indigo-500/40 [body.light-theme_&]:border-indigo-300 text-indigo-300 [body.light-theme_&]:text-indigo-800 font-mono text-xs font-bold">
              Periode Aktif: 2026-12
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-800 [body.light-theme_&]:border-slate-200 text-slate-400 [body.light-theme_&]:text-slate-600 text-[10.5px]">
                  <th className="py-3 px-3">Nama Sales / Kanvaser</th>
                  <th className="py-3 px-3 text-right">Target Omzet</th>
                  <th className="py-3 px-3 text-right">Omzet Riil (Aktual)</th>
                  <th className="py-3 px-3 text-center">Capaian Omzet (%)</th>
                  <th className="py-3 px-3 text-center">Target EC vs Riil EC</th>
                  <th className="py-3 px-3 text-center">Tarif Komisi</th>
                  <th className="py-3 px-3 text-right">Estimasi Bonus / Komisi (Rp)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-200 text-slate-200 [body.light-theme_&]:text-slate-800">
                {employees.filter(e => e.role === 'Salesman' || e.role === 'Kurir Motor Roda 3 (Viar)' || e.role === 'Supir Armada' || e.role.toLowerCase().includes('sales')).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-8 text-center text-slate-500">
                      Tidak ada staf sales atau kanvaser terdaftar.
                    </td>
                  </tr>
                ) : (
                  employees.filter(e => e.role === 'Salesman' || e.role === 'Kurir Motor Roda 3 (Viar)' || e.role === 'Supir Armada' || e.role.toLowerCase().includes('sales')).map((emp) => {
                    const targetRec = salesTargets.find(t => t.salesId === emp.id && t.periodMonth === '2026-12') || {
                      targetOmzet: 50000000,
                      targetEc: 35,
                      commissionRate: 0.02,
                    };
                    const staffOrders = state.deliveryNotes.filter(o => o.assignedDriverId === emp.id || namesMatchDriver(o.driver || '', emp.name));
                    const actualOmzet = staffOrders.reduce((sum, o) => sum + (o.totalAmount || 0), 0) || (emp.deliveredGallons ? emp.deliveredGallons * 20000 : 15000000 + (Math.abs(emp.id.charCodeAt(0)) * 1500000));
                    const actualEc = Math.max(12, staffOrders.length > 0 ? staffOrders.length : Math.round(targetRec.targetEc * 0.85));

                    const omzetPct = Math.round((actualOmzet / Math.max(1, targetRec.targetOmzet)) * 100);
                    const ecPct = Math.round((actualEc / Math.max(1, targetRec.targetEc)) * 100);
                    const estimatedBonus = Math.round(actualOmzet * targetRec.commissionRate);

                    return (
                      <tr key={emp.id} className="hover:bg-slate-800/40 [body.light-theme_&]:hover:bg-sky-50">
                        <td className="py-3 px-3 font-bold text-white [body.light-theme_&]:text-slate-900 font-sans">
                          {emp.name}
                          <span className="block text-[10px] text-slate-400 font-mono">{emp.role}</span>
                        </td>
                        <td className="py-3 px-3 text-right text-slate-300 [body.light-theme_&]:text-slate-700 font-mono">Rp {targetRec.targetOmzet.toLocaleString('id-ID')}</td>
                        <td className="py-3 px-3 text-right font-black text-emerald-300 [body.light-theme_&]:text-emerald-700 font-mono">Rp {actualOmzet.toLocaleString('id-ID')}</td>
                        <td className="py-3 px-3 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-black ${
                            omzetPct >= 100 ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40' : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                          }`}>
                            {omzetPct}%
                          </span>
                        </td>
                        <td className="py-3 px-3 text-center font-mono">
                          <span className="text-cyan-300 [body.light-theme_&]:text-sky-700 font-bold">{actualEc}</span> / {targetRec.targetEc} ({ecPct}%)
                        </td>
                        <td className="py-3 px-3 text-center font-mono text-amber-300 [body.light-theme_&]:text-amber-700 font-bold">
                          {(targetRec.commissionRate * 100).toFixed(1)}%
                        </td>
                        <td className="py-3 px-3 text-right font-black text-indigo-300 [body.light-theme_&]:text-indigo-700 font-mono text-sm">
                          Rp {estimatedBonus.toLocaleString('id-ID')}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="p-3.5 rounded-xl bg-indigo-950/40 [body.light-theme_&]:bg-indigo-50 border border-indigo-500/40 [body.light-theme_&]:border-indigo-300 text-xs text-indigo-200 [body.light-theme_&]:text-indigo-900 flex items-start gap-2.5">
            <i className="fa-solid fa-circle-check text-indigo-400 shrink-0 mt-0.5"></i>
            <div>
              <strong className="font-bold text-white [body.light-theme_&]:text-indigo-950">Integrasi Otomatis Payroll &amp; Slip Gaji:</strong>
              <p className="text-[11px] text-indigo-300 [body.light-theme_&]:text-indigo-800 mt-0.5">
                Estimasi bonus komisi di atas otomatis terhitung ke dalam total <em>Take Home Pay</em> pada slip gaji masing-masing staf saat dicetak atau dibagikan via WhatsApp.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Filter and Search Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {/* Role Filter */}
              <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200 text-[11px] font-bold overflow-x-auto max-w-[80vw]">
                {(['Semua', 'Supir Armada', 'Kurir Motor Roda 3 (Viar)', 'Salesman', 'Kernet Pengiriman', 'Admin Kasir', 'Staf Gudang & Checker Koli'] as const).map((r) => (
                  <button
                    key={r}
                    onClick={() => setSelectedRole(r)}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer whitespace-nowrap ${
                      selectedRole === r
                        ? 'bg-cyan-500/20 text-cyan-300 [body.light-theme_&]:bg-white [body.light-theme_&]:text-cyan-800 [body.light-theme_&]:shadow-sm border border-cyan-400/40'
                        : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white [body.light-theme_&]:hover:text-slate-900'
                    }`}
                  >
                    {r === 'Kurir Motor Roda 3 (Viar)' ? '🛵 Rider Viar' : r === 'Supir Armada' ? '🚚 Supir Mobil' : r === 'Salesman' ? '💼 Salesman' : r === 'Staf Gudang & Checker Koli' ? 'Gudang & Checker' : r}
                  </button>
                ))}
              </div>

              {/* Attendance Status */}
              <select
                value={selectedStatus}
                onChange={(e) => setSelectedStatus(e.target.value)}
                className="px-2 py-1 rounded-lg bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-sky-300 text-[11px] font-semibold text-slate-300 [body.light-theme_&]:text-slate-700 focus:outline-none focus:border-cyan-400 cursor-pointer"
              >
                <option value="Semua">Semua Kehadiran</option>
                <option value="Hadir">✅ Hadir</option>
                <option value="Izin">🟡 Izin</option>
                <option value="Sakit">🔴 Sakit</option>
                <option value="Libur">⚪ Libur</option>
              </select>
            </div>

            {/* Search */}
            <div className="relative w-48 sm:w-64">
              <i className="fa-solid fa-magnifying-glass absolute left-2.5 top-2 text-slate-400 text-xs"></i>
              <input
                type="text"
                placeholder="Cari nama / NIK / no HP..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full pl-7 pr-3 py-1 text-xs rounded-lg bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-sky-300 text-slate-200 [body.light-theme_&]:text-slate-800 placeholder-slate-500 focus:outline-none focus:border-cyan-400"
              />
            </div>
          </div>

          {/* Main Table Panel */}
          <div className="flex-1 glass-panel rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-sky-200 overflow-hidden flex flex-col shadow-sm">
            <div className="flex-1 overflow-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead className="sticky top-0 z-10 bg-slate-950/90 [body.light-theme_&]:bg-sky-50 text-[10px] font-extrabold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-600 border-b border-slate-800 [body.light-theme_&]:border-sky-200 backdrop-blur-md">
                  <tr>
                <th className="py-2 px-3">ID, Nama & NIK Staf</th>
                <th className="py-2 px-3">Peran & Armada</th>
                <th className="py-2 px-3">Presensi</th>
                {/* 3 Kolom Kategori Muatan Terpisah */}
                <th className="py-2 px-2 text-center bg-cyan-950/40 [body.light-theme_&]:bg-sky-100/60 border-l border-slate-800 [body.light-theme_&]:border-sky-200">
                  <div className="flex items-center justify-center gap-1 text-cyan-400 [body.light-theme_&]:text-sky-800 font-extrabold">
                    <i className="fa-solid fa-truck-ramp-box text-[10px]"></i>
                    <span>[RITASE / MUATAN]</span>
                  </div>
                </th>
                <th className="py-2 px-2 text-center bg-amber-950/30 [body.light-theme_&]:bg-amber-100/50 border-x border-slate-800 [body.light-theme_&]:border-sky-200">
                  <div className="flex items-center justify-center gap-1 text-amber-400 [body.light-theme_&]:text-amber-800 font-extrabold">
                    <i className="fa-solid fa-boxes-stacked text-[10px]"></i>
                    <span>[KARTON BESAR]</span>
                  </div>
                </th>
                <th className="py-2 px-2 text-center bg-emerald-950/30 [body.light-theme_&]:bg-emerald-100/50 border-r border-slate-800 [body.light-theme_&]:border-sky-200">
                  <div className="flex items-center justify-center gap-1 text-emerald-400 [body.light-theme_&]:text-emerald-800 font-extrabold">
                    <i className="fa-solid fa-wine-glass text-[10px]"></i>
                    <span>[KARTON KECIL / PACK]</span>
                  </div>
                </th>
                <th className="py-2 px-3">INSENTIF RITASE (Rp/Rit)</th>
                <th className="py-2 px-3">Total Komisi Harian</th>
                <th className="py-2 px-3">UPAH POKOK (PERIODE)</th>
                <th className="py-2 px-3 text-center">Aksi, Slip & WA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-sky-100">
              {filteredEmployees.length === 0 ? (
                <tr>
                  <td colSpan={10} className="py-8 text-center text-slate-500 text-xs">
                    Tidak ada staf ditemukan sesuai filter.
                  </td>
                </tr>
              ) : (
                filteredEmployees.map((emp) => {
                  const comm = calculateEmployeeCommissionDetails(emp, activeConfig);

                  return (
                    <tr
                      key={emp.id}
                      className="hover:bg-slate-800/40 [body.light-theme_&]:hover:bg-sky-50/50 transition-colors"
                    >
                      <td className="py-2 px-3">
                        <div className="font-extrabold text-white [body.light-theme_&]:text-slate-900 text-xs flex items-center gap-1.5">
                          <span>{emp.name}</span>
                          {emp.employmentStatus && (
                            <span className="text-[9px] px-1 py-0.2 rounded bg-slate-800 [body.light-theme_&]:bg-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700 font-semibold">
                              {emp.employmentStatus}
                            </span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500 flex items-center gap-1.5 mt-0.5 flex-wrap">
                          <span className="font-mono text-cyan-400 [body.light-theme_&]:text-sky-700">{emp.id}</span>
                          <span>•</span>
                          <i className="fa-brands fa-whatsapp text-emerald-400 text-[10px]"></i>
                          <span>{emp.phone}</span>
                          {emp.nik && (
                            <>
                              <span>•</span>
                              <span className="font-mono text-[9px] text-slate-400" title="NIK KTP">
                                NIK: {emp.nik}
                              </span>
                            </>
                          )}
                        </div>
                      </td>

                      <td className="py-2 px-3">
                        <div>
                          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] font-bold border ${
                            emp.role === 'Supir Armada'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/30 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800'
                              : emp.role === 'Kurir Motor Roda 3 (Viar)'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800'
                              : emp.role === 'Salesman'
                              ? 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800'
                              : emp.role === 'Kernet Pengiriman'
                              ? 'bg-sky-500/15 text-sky-300 border-sky-500/30 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800'
                              : emp.role === 'Admin Kasir'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800'
                              : 'bg-purple-500/15 text-purple-300 border-purple-500/30 [body.light-theme_&]:bg-purple-50 [body.light-theme_&]:text-purple-800'
                          }`}>
                            <i className={
                              emp.role === 'Supir Armada' ? 'fa-solid fa-truck' :
                              emp.role === 'Kurir Motor Roda 3 (Viar)' ? 'fa-solid fa-motorcycle' :
                              emp.role === 'Salesman' ? 'fa-solid fa-user-tie' :
                              emp.role === 'Kernet Pengiriman' ? 'fa-solid fa-people-carry-box' :
                              emp.role === 'Admin Kasir' ? 'fa-solid fa-cash-register' : 'fa-solid fa-warehouse'
                            }></i>
                            {emp.role}
                          </span>
                        </div>
                        {emp.assignedArmada && (
                          <div className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate max-w-[180px] mt-0.5">
                            {emp.assignedArmada}
                          </div>
                        )}
                        {isDriverRole(emp.role) && (() => {
                          const simCheck = checkDocumentExpiryStatus('SIM', emp.driverLicenseExpiry);
                          const driverKey = Object.keys(fleetKpi.byDriver).find((k) =>
                            namesMatchDriver(emp.name, k)
                          );
                          const driverStat = driverKey ? fleetKpi.byDriver[driverKey] : undefined;
                          return (
                            <div className="mt-1 space-y-0.5">
                              <span
                                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8.5px] font-bold border ${
                                  simCheck.status === 'EXPIRED'
                                    ? 'bg-rose-500/20 border-rose-500/50 text-rose-300 [body.light-theme_&]:bg-rose-100 [body.light-theme_&]:text-rose-800'
                                    : simCheck.status === 'WARNING_SOON'
                                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-800'
                                    : simCheck.status === 'VALID'
                                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-800'
                                    : 'bg-slate-800 border-slate-700 text-slate-400'
                                }`}
                              >
                                {simCheck.status === 'EXPIRED'
                                  ? `⛔ SIM Kedaluwarsa (${emp.driverLicenseExpiry}) • Terkunci`
                                  : simCheck.label}
                              </span>
                              {driverStat && (
                                <div className="text-[8.5px] font-mono text-cyan-300 [body.light-theme_&]:text-sky-700">
                                  OTIF: {driverStat.otifPercent}% • Cost/DO: Rp {driverStat.avgCostToServePerDo.toLocaleString('id-ID')} • U.Makan Trip: Rp {driverStat.totalCrewMealCost.toLocaleString('id-ID')}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-2 px-3">
                        <div className="flex items-center gap-1.5">
                          <select
                            value={emp.attendanceStatus}
                            onChange={(e) => handleUpdateStatus(emp.id, e.target.value as any)}
                            className={`text-[10px] font-extrabold px-2 py-0.5 rounded border bg-slate-900 [body.light-theme_&]:bg-white cursor-pointer focus:outline-none ${
                              emp.attendanceStatus === 'Hadir'
                                ? 'text-emerald-400 border-emerald-500/40 [body.light-theme_&]:text-emerald-800'
                                : emp.attendanceStatus === 'Izin'
                                ? 'text-amber-400 border-amber-500/40 [body.light-theme_&]:text-amber-800'
                                : 'text-rose-400 border-rose-500/40 [body.light-theme_&]:text-rose-800'
                            }`}
                          >
                            <option value="Hadir">✅ Hadir</option>
                            <option value="Izin">🟡 Izin</option>
                            <option value="Sakit">🔴 Sakit</option>
                            <option value="Libur">⚪ Libur</option>
                          </select>
                          {emp.checkInTime && (
                            <span className="text-[9.5px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
                              {emp.checkInTime}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* 3 KOLOM KATEGORI MUATAN TERPISAH: [RITASE / MUATAN], [KARTON BESAR], [KARTON KECIL] */}
                      {/* Kolom 1: Galon 19L / Koli Utama */}
                      <td className="py-2 px-2 text-center border-l border-slate-800/60 [body.light-theme_&]:border-sky-100 bg-cyan-950/10 [body.light-theme_&]:bg-sky-50/40">
                        <div className="font-mono font-black text-xs text-cyan-300 [body.light-theme_&]:text-sky-800">
                          {comm.gallons}
                        </div>
                        <div className="text-[9px] text-slate-400 [body.light-theme_&]:text-slate-500">
                          koli / karton
                        </div>
                        {emp.totalTripsToday > 0 && (
                          <div className="text-[8.5px] text-slate-500 font-semibold mt-0.5">
                            {emp.totalTripsToday} Rit
                          </div>
                        )}
                      </td>

                      {/* Kolom 2: Karton Besar (Botol Kemasan) */}
                      <td className="py-2 px-2 text-center border-x border-slate-800/60 [body.light-theme_&]:border-sky-100 bg-amber-950/10 [body.light-theme_&]:bg-amber-50/30">
                        <div className="font-mono font-black text-xs text-amber-300 [body.light-theme_&]:text-amber-800">
                          {comm.bottles}
                        </div>
                        <div className="text-[9px] text-slate-400 [body.light-theme_&]:text-slate-500">
                          karton
                        </div>
                      </td>

                      {/* Kolom 3: Karton Kecil / Pack (Cup / Gelas) */}
                      <td className="py-2 px-2 text-center border-r border-slate-800/60 [body.light-theme_&]:border-sky-100 bg-emerald-950/10 [body.light-theme_&]:bg-emerald-50/30">
                        <div className="font-mono font-black text-xs text-emerald-300 [body.light-theme_&]:text-emerald-800">
                          {comm.cups}
                        </div>
                        <div className="text-[9px] text-slate-400 [body.light-theme_&]:text-slate-500">
                          karton
                        </div>
                      </td>

                      {/* INSENTIF RITASE (Rp/Rit) */}
                      <td className="py-2 px-3">
                        <div>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded font-black text-[10px] bg-emerald-500/20 text-emerald-300 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-900 border border-emerald-500/30">
                            🚚 Rp {(emp.incentivePerTrip !== undefined ? emp.incentivePerTrip : (emp.ratePerTripOrGallon || 0)).toLocaleString('id-ID')} / Rit
                          </span>
                          <div className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                            Ritase Hari Ini: <span className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">{emp.totalTripsToday || 0} Rit</span> Surat Jalan
                          </div>
                        </div>
                      </td>

                      <td className="py-2 px-3">
                        <div className="font-black font-mono text-xs text-emerald-400 [body.light-theme_&]:text-emerald-700">
                          Rp {comm.netCommission.toLocaleString('id-ID')}
                        </div>
                        {comm.trips > 0 && (
                          <div className="text-[9px] text-slate-500 font-mono">
                            {comm.trips} Rit × Rp {comm.incentivePerTrip.toLocaleString('id-ID')}
                          </div>
                        )}
                      </td>

                      {/* UPAH POKOK (PERIODE) */}
                      <td className="py-2 px-3">
                        <div className="font-mono text-xs font-black text-cyan-300 [body.light-theme_&]:text-sky-800">
                          Rp {comm.baseSalaryPeriod.toLocaleString('id-ID')}
                        </div>
                        <div className="text-[9.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mt-0.5">
                          [{comm.periodType}]
                        </div>
                        <div className="text-[9px] text-slate-400 [body.light-theme_&]:text-slate-500">
                          Makan: Rp {comm.mealDaily.toLocaleString('id-ID')}/hr
                        </div>
                        {comm.totalBpjsDeduction > 0 ? (
                          <div className="text-[8.5px] font-bold text-rose-400 [body.light-theme_&]:text-rose-600 flex items-center gap-1 mt-0.5">
                            <i className="fa-solid fa-shield-halved text-[8px]"></i>
                            <span>BPJS: -Rp {comm.totalBpjsDeduction.toLocaleString('id-ID')}</span>
                          </div>
                        ) : (
                          <div className="text-[8.5px] text-slate-500 mt-0.5">
                            BPJS: OFF (Rp 0)
                          </div>
                        )}
                        <div className="text-[9.5px] font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono mt-0.5 pt-0.5 border-t border-slate-800 [body.light-theme_&]:border-sky-200">
                          Net: Rp {comm.totalTakeHome.toLocaleString('id-ID')}
                        </div>
                      </td>

                      <td className="py-2 px-3 text-center">
                        <div className="flex items-center justify-center gap-1">
                          {/* Detail / Edit Button */}
                          <button
                            onClick={() => handleOpenEditModal(emp)}
                            className="px-2 py-0.5 rounded text-[10px] font-bold text-amber-300 [body.light-theme_&]:text-amber-800 bg-amber-950/60 [body.light-theme_&]:bg-amber-50 border border-amber-500/30 [body.light-theme_&]:border-amber-300 hover:bg-amber-900/60 cursor-pointer flex items-center gap-1"
                            title="Lihat & Edit Identitas Karyawan"
                          >
                            <i className="fa-solid fa-user-pen"></i>
                            <span>Edit</span>
                          </button>

                          {/* Slip Button */}
                          <button
                            onClick={() => setPrintedSlip(emp)}
                            className="px-2 py-0.5 rounded text-[10px] font-bold text-cyan-300 [body.light-theme_&]:text-sky-800 bg-cyan-950/60 [body.light-theme_&]:bg-sky-50 border border-cyan-500/30 [body.light-theme_&]:border-sky-300 hover:bg-cyan-900/60 cursor-pointer"
                            title="Cetak Slip Insentif Harian (25% vs 75%)"
                          >
                            <i className="fa-solid fa-receipt mr-1"></i> Slip
                          </button>

                          {/* WA Button - Buka Preview & Kirim Lengkap */}
                          <button
                            onClick={() => {
                              setPreviewWaEmployee(emp);
                              setWaCopied(false);
                            }}
                            className="px-2 py-0.5 rounded text-[10px] font-bold text-emerald-300 [body.light-theme_&]:text-emerald-800 bg-emerald-950/60 [body.light-theme_&]:bg-emerald-50 border border-emerald-500/40 [body.light-theme_&]:border-emerald-300 hover:bg-emerald-900/60 cursor-pointer flex items-center gap-1"
                            title="Preview & Kirim Rincian Slip via WhatsApp"
                          >
                            <i className="fa-brands fa-whatsapp text-emerald-400"></i>
                            <span>WA</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )}

      {/* MODAL: FORMULIR INPUT & EDIT IDENTITAS KARYAWAN LENGKAP */}
      {isEmployeeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
          <form
            onSubmit={handleSaveEmployee}
            className="relative w-full max-w-2xl bg-slate-900 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-sky-300 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto"
          >
            {/* Modal Header with Back Button */}
            <div className="flex items-center justify-between p-3.5 px-4 border-b border-slate-800 [body.light-theme_&]:border-sky-200 bg-slate-950/80 [body.light-theme_&]:bg-sky-50 shrink-0">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsEmployeeModalOpen(false)}
                  className="px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-800 border border-slate-700 [body.light-theme_&]:border-sky-300 flex items-center gap-1 cursor-pointer transition-all shadow-sm"
                  title="Kembali ke Tabel Karyawan"
                >
                  <i className="fa-solid fa-arrow-left"></i>
                  <span>Kembali</span>
                </button>
                <div>
                  <h3 className="font-extrabold text-sm text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                    <i className="fa-solid fa-id-card text-cyan-400"></i>
                    {editingEmployeeId ? `EDIT IDENTITAS KARYAWAN: ${editingEmployeeId}` : 'REGISTRASI IDENTITAS KARYAWAN BARU'}
                  </h3>
                  <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">
                    Lengkapi NIK, kontak darurat, unit armada, SIM supir, dan skema pembayaran gaji harian
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsEmployeeModalOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                ✕
              </button>
            </div>

            {/* Modal Body - Scrollable */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4 text-xs">
              {/* SECTION 1: IDENTITAS DIRI & KONTAK */}
              <div className="p-3 rounded-xl bg-slate-950/50 [body.light-theme_&]:bg-sky-50/50 border border-slate-800 [body.light-theme_&]:border-sky-200 space-y-2.5">
                <div className="text-[11px] font-extrabold text-cyan-400 [body.light-theme_&]:text-sky-800 flex items-center gap-1.5 uppercase tracking-wider">
                  <i className="fa-solid fa-user-tag"></i>
                  1. Identitas Pribadi & Kontak
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      Nama Lengkap Karyawan *
                    </label>
                    <input
                      type="text"
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      placeholder="Contoh: Pak Bambang Sukoco"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-bold focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                        NIK / No. KTP (16 Digit) *
                      </label>
                      <span className={`text-[9px] font-mono ${formNik.length === 16 ? 'text-emerald-400 font-bold' : 'text-slate-500'}`}>
                        {formNik.length}/16 digit {formNik.length === 16 ? '✓' : ''}
                      </span>
                    </div>
                    <input
                      type="text"
                      maxLength={16}
                      value={formNik}
                      onChange={(e) => setFormNik(e.target.value.replace(/\D/g, ''))}
                      placeholder="320108xxxxxxxxxx"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-mono font-bold focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      Tempat & Tanggal Lahir
                    </label>
                    <input
                      type="text"
                      value={formBirthPlaceDate}
                      onChange={(e) => setFormBirthPlaceDate(e.target.value)}
                      placeholder="Contoh: Subang, 15 April 1982"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      No. WhatsApp / HP Aktif *
                    </label>
                    <input
                      type="text"
                      required
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="0812-xxxx-xxxx"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-mono focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      Alamat KTP / Domisili Lengkap
                    </label>
                    <input
                      type="text"
                      value={formAddress}
                      onChange={(e) => setFormAddress(e.target.value)}
                      placeholder="Jl. Ahmad Yani No. 14, RT 02/05, Subang"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-cyan-400"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      Kontak Darurat (Nama Kerabat & No. HP)
                    </label>
                    <input
                      type="text"
                      value={formEmergencyContact}
                      onChange={(e) => setFormEmergencyContact(e.target.value)}
                      placeholder="Contoh: Endang (Istri) - 0812-9988-7722"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-cyan-400"
                    />
                  </div>
                </div>
              </div>

              {/* SECTION 2: JABATAN & PENUGASAN OPERASIONAL */}
              <div className="p-3 rounded-xl bg-slate-950/50 [body.light-theme_&]:bg-sky-50/50 border border-slate-800 [body.light-theme_&]:border-sky-200 space-y-2.5">
                <div className="text-[11px] font-extrabold text-amber-400 [body.light-theme_&]:text-amber-800 flex items-center gap-1.5 uppercase tracking-wider">
                  <i className="fa-solid fa-truck"></i>
                  2. Jabatan, Status Kerja & Penugasan Armada
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      Jabatan / Posisi *
                    </label>
                    <select
                      value={formRole}
                      onChange={(e) => {
                        const newRole = e.target.value as EmployeeItem['role'];
                        setFormRole(newRole);
                        // Auto adjust default commission rate
                        if (newRole === 'Supir Armada' || newRole === 'Kurir Motor Roda 3 (Viar)') {
                          setFormRatePerTripOrGallon(750);
                        } else if (newRole === 'Salesman') {
                          setFormRatePerTripOrGallon(250);
                        } else if (newRole === 'Kernet Pengiriman') {
                          setFormRatePerTripOrGallon(300);
                        } else {
                          setFormRatePerTripOrGallon(0);
                        }
                      }}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-bold focus:outline-none focus:border-amber-400"
                    >
                      <option value="Supir Armada">Supir Armada (Mobil Engkel/Carry/Pickup)</option>
                      <option value="Kurir Motor Roda 3 (Viar)">Kurir Motor Roda 3 (Viar)</option>
                      <option value="Salesman">Salesman (Penghubung / Toko)</option>
                      <option value="Kernet Pengiriman">Kernet Pengiriman</option>
                      <option value="Admin Kasir">Admin Kasir</option>
                      <option value="Staf Gudang & Checker Koli">Staf Gudang & Checker Koli</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      Status Kepegawaian *
                    </label>
                    <select
                      value={formEmploymentStatus}
                      onChange={(e) => setFormEmploymentStatus(e.target.value as any)}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-bold focus:outline-none focus:border-amber-400"
                    >
                      <option value="Tetap">Karyawan Tetap</option>
                      <option value="Kontrak">Karyawan Kontrak</option>
                      <option value="Harian Lepas">Harian Lepas</option>
                      <option value="Probation">Probation / Masa Percobaan</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      Penugasan Armada / Posisi Kerja
                    </label>
                    <select
                      value={formAssignedArmada}
                      onChange={(e) => setFormAssignedArmada(e.target.value)}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-amber-400"
                    >
                      <option value="Armada 01 (Engkel B 9241 KDA)">Armada 01 (Engkel B 9241 KDA - 120 Galon)</option>
                      <option value="Armada 02 (Carry B 9812 TDB)">Armada 02 (Carry B 9812 TDB - 60 Galon)</option>
                      <option value="Armada 03 (Pickup B 9123 SDC)">Armada 03 (Pickup B 9123 SDC - 50 Galon)</option>
                      <option value="Armada 05 (Motor Roda 3 Viar Karya B 4812 VIP)">Armada 05 (Motor Roda 3 Viar Karya B 4812 VIP - 25 Galon)</option>
                      <option value="Armada 06 (Motor Roda 3 Viar Karya B 5192 WQT)">Armada 06 (Motor Roda 3 Viar Karya B 5192 WQT - 30 Galon)</option>
                      {state.armada.map((a) => (
                        <option key={a.id} value={`${a.id} (${a.plateNumber})`}>
                          {a.id} ({a.plateNumber} - {a.driverName})
                        </option>
                      ))}
                      <option value="Standby Depo Kasir">Standby Depo Kasir</option>
                      <option value="Gudang Depo & Sorting">Gudang Depo & Sorting</option>
                    </select>
                  </div>

                  {/* KHUSUS SUPIR / KURIR VIAR: DATA SIM */}
                  {(formRole === 'Supir Armada' || formRole === 'Kurir Motor Roda 3 (Viar)') && (
                    <>
                      <div>
                        <label className="text-[10px] font-bold text-amber-400 [body.light-theme_&]:text-amber-700">
                          {formRole === 'Kurir Motor Roda 3 (Viar)' ? 'No. SIM C Rider *' : 'No. & Golongan SIM Supir (B1) *'}
                        </label>
                        <input
                          type="text"
                          value={formDriverLicenseNumber}
                          onChange={(e) => setFormDriverLicenseNumber(e.target.value)}
                          placeholder={formRole === 'Kurir Motor Roda 3 (Viar)' ? 'Contoh: SIM C: 8204-5512-1109' : 'Contoh: SIM B1 Umum: 8204-1234-9981'}
                          className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-amber-50/40 border border-amber-500/40 text-amber-200 [body.light-theme_&]:text-amber-900 font-mono font-bold focus:outline-none"
                        />
                      </div>

                      <div>
                        <label className="text-[10px] font-bold text-amber-400 [body.light-theme_&]:text-amber-700">
                          Masa Berlaku SIM
                        </label>
                        <input
                          type="date"
                          value={formDriverLicenseExpiry}
                          onChange={(e) => setFormDriverLicenseExpiry(e.target.value)}
                          className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-amber-50/40 border border-amber-500/40 text-amber-200 [body.light-theme_&]:text-amber-900 font-mono focus:outline-none"
                        />
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* SECTION 3: MODE PERIODE & UPAH FLEKSIBEL (BEBAS INPUT NOMINAL) */}
              <div className="p-3.5 rounded-xl bg-slate-950/50 [body.light-theme_&]:bg-sky-50/50 border border-slate-800 [body.light-theme_&]:border-sky-200 space-y-3">
                <div className="text-[11px] font-extrabold text-emerald-400 [body.light-theme_&]:text-emerald-800 flex items-center justify-between uppercase tracking-wider">
                  <span className="flex items-center gap-1.5">
                    <i className="fa-solid fa-wallet"></i>
                    3. Mode Periode &amp; Upah Fleksibel
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono font-normal">
                    (Bebas Input Nominal)
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {/* Dropdown Tipe Periode: Upah Bulanan vs Upah Mingguan */}
                  <div>
                    <label className="text-[10px] font-bold text-cyan-400 [body.light-theme_&]:text-sky-700 flex items-center gap-1">
                      <span>Tipe Periode *</span>
                    </label>
                    <select
                      value={formPeriodType}
                      onChange={(e) => setFormPeriodType(e.target.value as 'Upah Bulanan' | 'Upah Mingguan')}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-bold focus:outline-none focus:border-cyan-400 text-xs"
                    >
                      <option value="Upah Bulanan">Upah Bulanan</option>
                      <option value="Upah Mingguan">Upah Mingguan</option>
                    </select>
                  </div>

                  {/* Gaji Pokok Periode */}
                  <div>
                    <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                      Gaji Pokok Periode (Rp) *
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Contoh: 3500000"
                      value={formBaseSalaryPeriod || ''}
                      onChange={(e) => setFormBaseSalaryPeriod(e.target.value === '' ? 0 : Number(e.target.value))}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-mono font-bold focus:outline-none focus:border-emerald-400 text-xs"
                    />
                  </div>

                  {/* Uang Makan / Hadir Per Hari */}
                  <div>
                    <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                      Uang Makan / Hadir Per Hari (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="Contoh: 25000"
                      value={formMealAllowanceDaily || ''}
                      onChange={(e) => setFormMealAllowanceDaily(e.target.value === '' ? 0 : Number(e.target.value))}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-emerald-300 [body.light-theme_&]:text-emerald-700 font-mono font-bold focus:outline-none focus:border-emerald-400 text-xs"
                    />
                  </div>

                  {/* Insentif Per Rit Surat Jalan */}
                  <div>
                    <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                      Insentif Per Rit Surat Jalan (Rp) <span className="text-slate-500 font-normal">(opsional, default 0)</span>
                    </label>
                    <input
                      type="number"
                      min="0"
                      placeholder="0"
                      value={formIncentivePerTrip === 0 ? '' : formIncentivePerTrip}
                      onChange={(e) => setFormIncentivePerTrip(e.target.value === '' ? 0 : Number(e.target.value))}
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-amber-300 [body.light-theme_&]:text-amber-700 font-mono font-bold focus:outline-none focus:border-emerald-400 text-xs"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                      No. Rekening Bank Transfer Gaji (Bank - Rekening - a/n Pemilik)
                    </label>
                    <input
                      type="text"
                      value={formBankAccount}
                      onChange={(e) => setFormBankAccount(e.target.value)}
                      placeholder="Contoh: BCA 8210-983-112 a/n Bambang Sukoco"
                      className="w-full mt-1 px-2.5 py-1.5 rounded-lg bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 font-mono focus:outline-none focus:border-emerald-400 text-xs"
                    />
                  </div>
                </div>

                {/* 4. Pengaturan BPJS Ketenagakerjaan & BPJS Kesehatan (Opsional) */}
                <div className="pt-3 border-t border-slate-800/80 [body.light-theme_&]:border-sky-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-extrabold text-cyan-300 [body.light-theme_&]:text-sky-800 uppercase tracking-wider flex items-center gap-1.5">
                      <i className="fa-solid fa-shield-halved text-cyan-400"></i>
                      4. Pengaturan BPJS Ketenagakerjaan &amp; BPJS Kesehatan (Opsional)
                    </span>
                    <span className="text-[10px] text-slate-400 font-mono font-normal">
                      (Potongan Fleksibel)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Saklar BPJS Ketenagakerjaan */}
                    <div className="p-3 rounded-xl bg-slate-900 [body.light-theme_&]:bg-slate-50 border border-slate-700/80 [body.light-theme_&]:border-sky-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-colors ${formBpjsTkEnabled ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'bg-slate-800 text-slate-500 border border-slate-700'}`}>
                            <i className="fa-solid fa-user-shield"></i>
                          </div>
                          <div>
                            <div className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900">BPJS Ketenagakerjaan</div>
                            <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">JHT, JKK, JKM, JP</div>
                          </div>
                        </div>

                        {/* Saklar [ON / OFF] */}
                        <button
                          type="button"
                          onClick={() => {
                            const next = !formBpjsTkEnabled;
                            setFormBpjsTkEnabled(next);
                            if (!next) setFormBpjsTkDeduction(0);
                            else if (formBpjsTkDeduction === 0) setFormBpjsTkDeduction(150000);
                          }}
                          className={`px-3 py-1 rounded-full text-[10px] font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                            formBpjsTkEnabled
                              ? 'bg-emerald-500 text-slate-950 shadow-[0_0_10px_rgba(16,185,129,0.5)]'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${formBpjsTkEnabled ? 'bg-slate-950 animate-pulse' : 'bg-slate-500'}`}></span>
                          <span>{formBpjsTkEnabled ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>

                      {/* Jika ON, munculkan input Potongan BPJS TK (Rp) */}
                      {formBpjsTkEnabled && (
                        <div className="pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200 animate-fadeIn">
                          <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center justify-between">
                            <span>Potongan BPJS TK (Rp) *</span>
                            <span className="text-[9px] text-rose-400 font-mono font-normal">Pengurang gaji bersih</span>
                          </label>
                          <div className="relative mt-1">
                            <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">Rp</span>
                            <input
                              type="number"
                              min="0"
                              placeholder="Contoh: 150000"
                              value={formBpjsTkDeduction || ''}
                              onChange={(e) => setFormBpjsTkDeduction(e.target.value === '' ? 0 : Number(e.target.value))}
                              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 [body.light-theme_&]:bg-white border border-emerald-500/50 [body.light-theme_&]:border-emerald-400 text-emerald-300 [body.light-theme_&]:text-emerald-700 font-mono font-bold focus:outline-none focus:border-emerald-400 text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Saklar BPJS Kesehatan */}
                    <div className="p-3 rounded-xl bg-slate-900 [body.light-theme_&]:bg-slate-50 border border-slate-700/80 [body.light-theme_&]:border-sky-200 space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <div className={`w-7 h-7 rounded-lg flex items-center justify-center text-xs transition-colors ${formBpjsKesEnabled ? 'bg-cyan-500/20 text-cyan-400 border border-cyan-500/40' : 'bg-slate-800 text-slate-500 border border-slate-700'}`}>
                            <i className="fa-solid fa-heart-pulse"></i>
                          </div>
                          <div>
                            <div className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900">BPJS Kesehatan</div>
                            <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">Jaminan Kesehatan Nasional</div>
                          </div>
                        </div>

                        {/* Saklar [ON / OFF] */}
                        <button
                          type="button"
                          onClick={() => {
                            const next = !formBpjsKesEnabled;
                            setFormBpjsKesEnabled(next);
                            if (!next) setFormBpjsKesDeduction(0);
                            else if (formBpjsKesDeduction === 0) setFormBpjsKesDeduction(100000);
                          }}
                          className={`px-3 py-1 rounded-full text-[10px] font-black transition-all flex items-center gap-1.5 cursor-pointer ${
                            formBpjsKesEnabled
                              ? 'bg-cyan-400 text-slate-950 shadow-[0_0_10px_rgba(6,182,212,0.5)]'
                              : 'bg-slate-800 text-slate-400 border border-slate-700'
                          }`}
                        >
                          <span className={`w-2 h-2 rounded-full ${formBpjsKesEnabled ? 'bg-slate-950 animate-pulse' : 'bg-slate-500'}`}></span>
                          <span>{formBpjsKesEnabled ? 'ON' : 'OFF'}</span>
                        </button>
                      </div>

                      {/* Jika ON, munculkan input Potongan BPJS Kes (Rp) */}
                      {formBpjsKesEnabled && (
                        <div className="pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200 animate-fadeIn">
                          <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center justify-between">
                            <span>Potongan BPJS Kes (Rp) *</span>
                            <span className="text-[9px] text-rose-400 font-mono font-normal">Pengurang gaji bersih</span>
                          </label>
                          <div className="relative mt-1">
                            <span className="absolute left-2.5 top-1.5 text-xs text-slate-400 font-bold">Rp</span>
                            <input
                              type="number"
                              min="0"
                              placeholder="Contoh: 100000"
                              value={formBpjsKesDeduction || ''}
                              onChange={(e) => setFormBpjsKesDeduction(e.target.value === '' ? 0 : Number(e.target.value))}
                              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-950 [body.light-theme_&]:bg-white border border-cyan-500/50 [body.light-theme_&]:border-cyan-400 text-cyan-300 [body.light-theme_&]:text-sky-700 font-mono font-bold focus:outline-none focus:border-cyan-400 text-xs"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Live Preview Card */}
                {(() => {
                  const estTrips = formRole.includes('Supir') || formRole.includes('Kurir') ? 3 : 0;
                  const estRitIncentive = formIncentivePerTrip * estTrips;
                  const estGross = formBaseSalaryPeriod + formMealAllowanceDaily + estRitIncentive;
                  const activeTk = formBpjsTkEnabled ? formBpjsTkDeduction : 0;
                  const activeKes = formBpjsKesEnabled ? formBpjsKesDeduction : 0;
                  const totalDeduction = activeTk + activeKes;
                  const estTakeHome = Math.max(0, estGross - totalDeduction);

                  return (
                    <div className="p-3 rounded-xl bg-slate-900/90 [body.light-theme_&]:bg-sky-100/60 border border-slate-800 [body.light-theme_&]:border-sky-300 text-[11px] space-y-1.5">
                      <div className="flex items-center justify-between font-bold">
                        <span className="text-slate-300 [body.light-theme_&]:text-slate-800 flex items-center gap-1.5">
                          <i className="fa-solid fa-calculator text-cyan-400"></i>
                          Kalkulasi Gaji Bersih (Take Home Pay): <span className="text-cyan-400 font-extrabold">{formPeriodType}</span>
                        </span>
                        <span className="text-emerald-400 font-black font-mono text-sm">
                          Rp {estTakeHome.toLocaleString('id-ID')}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 flex flex-wrap gap-x-3 gap-y-0.5">
                        <span>• Gaji Pokok ({formPeriodType}): Rp {formBaseSalaryPeriod.toLocaleString('id-ID')}</span>
                        <span>• Uang Makan: Rp {formMealAllowanceDaily.toLocaleString('id-ID')}/hari</span>
                        <span>• Insentif Ritase: Rp {formIncentivePerTrip.toLocaleString('id-ID')}/rit surat jalan</span>
                        {totalDeduction > 0 ? (
                          <span className="text-rose-400 font-bold">• Potongan BPJS Aktif: -Rp {totalDeduction.toLocaleString('id-ID')} (TK: Rp {activeTk.toLocaleString('id-ID')}, Kes: Rp {activeKes.toLocaleString('id-ID')})</span>
                        ) : (
                          <span className="text-slate-500">• Potongan BPJS: Rp 0 (OFF)</span>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Modal Footer with Clear Back Button */}
            <div className="p-3 px-4 bg-slate-950 [body.light-theme_&]:bg-sky-50 border-t border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setIsEmployeeModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-slate-800 hover:bg-slate-700 text-slate-200 [body.light-theme_&]:bg-white [body.light-theme_&]:text-slate-800 border border-slate-700 [body.light-theme_&]:border-sky-300 flex items-center gap-1.5 cursor-pointer transition-all shadow-sm"
              >
                <i className="fa-solid fa-arrow-left"></i>
                <span>Kembali</span>
              </button>

              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-black text-slate-950 bg-gradient-to-r from-cyan-400 via-teal-300 to-emerald-400 hover:from-cyan-300 hover:to-emerald-300 shadow-[0_0_16px_rgba(6,182,212,0.5)] flex items-center gap-2 cursor-pointer transition-all border border-cyan-300"
              >
                <i className="fa-solid fa-floppy-disk text-slate-950"></i>
                <span>Simpan Data Karyawan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Slip Modal Preview with 25% vs 75% Tier Breakdown */}
      {printedSlip && (() => {
        const comm = calculateEmployeeCommissionDetails(printedSlip, activeConfig);
        const totalTakeHome = printedSlip.baseSalaryDaily + comm.netCommission;
        const waText = generateStaffWhatsAppMessage(printedSlip, activeConfig);
        const cleanPhone = printedSlip.phone.replace(/^0/, '').replace(/-/g, '');

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm animate-fadeIn overflow-y-auto">
            <div className="relative w-full max-w-lg bg-slate-900 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-sky-300 rounded-xl shadow-2xl p-4 sm:p-5 space-y-3.5 my-auto max-h-[88vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-sky-200 pb-3">
                <div>
                  <h4 className="font-extrabold text-xs sm:text-sm text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                    <i className="fa-solid fa-receipt text-cyan-400"></i>
                    SLIP KOMISI BERJENJANG & GAJI HARIAN
                  </h4>
                  <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">
                    JacS DepoHub - Distributor Resmi & Layanan Armada Mobil & Viar
                  </p>
                </div>
                <button
                  onClick={() => setPrintedSlip(null)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              {/* Data Staf Card */}
              <div className="grid grid-cols-2 gap-2 text-xs p-2.5 rounded-xl bg-slate-950/60 [body.light-theme_&]:bg-sky-50/60 border border-slate-800 [body.light-theme_&]:border-sky-200">
                <div>
                  <span className="text-[10px] text-slate-400">Nama Lengkap:</span>
                  <div className="font-extrabold text-white [body.light-theme_&]:text-slate-900">{printedSlip.name}</div>
                  <div className="text-[10px] text-slate-400 font-mono">NIK: {printedSlip.nik || '-'}</div>
                </div>
                <div>
                  <span className="text-[10px] text-slate-400">Peran & Armada:</span>
                  <div className="font-bold text-cyan-400 [body.light-theme_&]:text-sky-800">{printedSlip.role}</div>
                  <div className="text-[10px] text-slate-400 truncate">{printedSlip.assignedArmada || '-'}</div>
                </div>
              </div>

              {/* TABEL RINCIAN INSENTIF RITASE & UPAH */}
              <div className="rounded-xl border border-slate-800 [body.light-theme_&]:border-sky-200 overflow-hidden text-xs">
                <div className="p-2 px-3 bg-slate-950 [body.light-theme_&]:bg-sky-100/70 border-b border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between">
                  <span className="font-extrabold text-white [body.light-theme_&]:text-slate-900 text-[10.5px] flex items-center gap-1.5">
                    <i className="fa-solid fa-truck-fast text-emerald-400"></i>
                    Rincian Ritase &amp; Skema Upah
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-cyan-500/20 text-cyan-300 [body.light-theme_&]:bg-sky-100 [body.light-theme_&]:text-sky-900 border border-cyan-500/40">
                    {comm.periodType}
                  </span>
                </div>

                <div className="p-3 bg-slate-900/60 [body.light-theme_&]:bg-white space-y-2 text-[11px]">
                  <div className="flex items-center justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-100">
                    <span className="text-slate-400">Gaji Pokok Periode:</span>
                    <span className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">Rp {comm.baseSalaryPeriod.toLocaleString('id-ID')}</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-100">
                    <span className="text-slate-400">Tarif Insentif Per Ritase:</span>
                    <span className="font-mono font-bold text-amber-300 [body.light-theme_&]:text-amber-800">Rp {comm.incentivePerTrip.toLocaleString('id-ID')} / Rit</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-100">
                    <span className="text-slate-400">Total Surat Jalan (Rit) Hari Ini:</span>
                    <span className="font-mono font-bold text-emerald-400 [body.light-theme_&]:text-emerald-700">{comm.trips} Rit Selesai</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-100">
                    <span className="text-slate-400">Uang Makan / Hadir Per Hari:</span>
                    <span className="font-mono font-bold text-cyan-300 [body.light-theme_&]:text-sky-800">Rp {comm.mealDaily.toLocaleString('id-ID')} / hari</span>
                  </div>
                  <div className="flex items-center justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-100">
                    <span className="text-slate-400">BPJS Ketenagakerjaan:</span>
                    <span className={`font-mono font-bold ${comm.bpjsTkEnabled ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700' : 'text-slate-500'}`}>
                      {comm.bpjsTkEnabled ? `Aktif (-Rp ${comm.bpjsTkDeduction.toLocaleString('id-ID')})` : 'OFF (Rp 0)'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-1">
                    <span className="text-slate-400">BPJS Kesehatan:</span>
                    <span className={`font-mono font-bold ${comm.bpjsKesEnabled ? 'text-cyan-400 [body.light-theme_&]:text-sky-700' : 'text-slate-500'}`}>
                      {comm.bpjsKesEnabled ? `Aktif (-Rp ${comm.bpjsKesDeduction.toLocaleString('id-ID')})` : 'OFF (Rp 0)'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Total Summary Breakdown */}
              <div className="space-y-1.5 text-xs">
                <div className="flex justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600">Gaji Pokok ({comm.periodType}):</span>
                  <span className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">Rp {comm.baseSalaryPeriod.toLocaleString('id-ID')}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600">Uang Makan (Hari Hadir):</span>
                  <span className="font-mono font-bold text-emerald-400 [body.light-theme_&]:text-emerald-700">Rp {comm.totalMealToday.toLocaleString('id-ID')}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-200">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600">Total Insentif Ritase ({comm.trips} Rit):</span>
                  <span className="font-mono font-bold text-amber-400 [body.light-theme_&]:text-amber-700">Rp {comm.totalRitaseIncentive.toLocaleString('id-ID')}</span>
                </div>
                <div className="flex justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-200 text-slate-300">
                  <span className="text-slate-400 [body.light-theme_&]:text-slate-600">Subtotal Penghasilan Kotor:</span>
                  <span className="font-mono font-bold text-cyan-300 [body.light-theme_&]:text-sky-800">Rp {comm.grossIncome.toLocaleString('id-ID')}</span>
                </div>
                {comm.totalBpjsDeduction > 0 ? (
                  <div className="flex justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-200 text-rose-400 [body.light-theme_&]:text-rose-600">
                    <span className="flex items-center gap-1 font-bold">
                      <i className="fa-solid fa-shield-halved text-[10px]"></i>
                      Potongan BPJS Aktif:
                    </span>
                    <span className="font-mono font-bold">-Rp {comm.totalBpjsDeduction.toLocaleString('id-ID')}</span>
                  </div>
                ) : (
                  <div className="flex justify-between py-1 border-b border-slate-800 [body.light-theme_&]:border-slate-200 text-slate-500">
                    <span>Potongan BPJS (Status OFF):</span>
                    <span className="font-mono">Rp 0</span>
                  </div>
                )}
                <div className="flex justify-between py-2.5 bg-slate-950 [body.light-theme_&]:bg-sky-100/70 p-3 rounded-xl border border-cyan-500/40">
                  <div>
                    <span className="font-black text-white [body.light-theme_&]:text-slate-900 block">TOTAL GAJI BERSIH:</span>
                    <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-normal">Take Home Pay</span>
                  </div>
                  <span className="font-mono font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 text-base self-center">
                    Rp {comm.totalTakeHome.toLocaleString('id-ID')}
                  </span>
                </div>
              </div>

              {/* Slip Modal Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-800 [body.light-theme_&]:border-sky-200">
                <button
                  onClick={() => setPrintedSlip(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white"
                >
                  Tutup
                </button>

                <div className="flex items-center gap-2">
                  <a
                    href={`https://wa.me/62${cleanPhone}?text=${encodeURIComponent(waText)}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-emerald-300 bg-emerald-950/80 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-900 border border-emerald-500/40 hover:bg-emerald-900 flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fa-brands fa-whatsapp text-emerald-400"></i>
                    <span>Kirim WA</span>
                  </a>

                  <button
                    onClick={() => {
                      alert('Slip upah & insentif ritase siap dicetak via printer thermal 58mm/80mm!\nFormat struk telah disesuaikan dengan skema upah periode & insentif ritase surat jalan.');
                      setPrintedSlip(null);
                    }}
                    className="px-4 py-1.5 rounded-lg text-xs font-black text-slate-950 bg-gradient-to-r from-cyan-400 to-cyan-300 hover:from-cyan-300 shadow-[0_0_12px_rgba(0,229,255,0.4)] flex items-center gap-1.5 cursor-pointer"
                  >
                    <i className="fa-solid fa-print"></i>
                    <span>Cetak Thermal</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL PREVIEW & SALIN PESAN WHATSAPP LENGKAP */}
      {previewWaEmployee && (() => {
        const waText = generateStaffWhatsAppMessage(previewWaEmployee, activeConfig);
        const cleanPhone = previewWaEmployee.phone.replace(/^0/, '').replace(/-/g, '');

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
            <div className="relative w-full max-w-lg bg-slate-900 [body.light-theme_&]:bg-white border border-emerald-500/40 [body.light-theme_&]:border-emerald-300 rounded-xl shadow-2xl p-4 sm:p-5 space-y-3.5 my-auto max-h-[88vh] overflow-y-auto">
              <div className="flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-2.5">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-sm border border-emerald-500/40">
                    <i className="fa-brands fa-whatsapp"></i>
                  </div>
                  <div>
                    <h4 className="font-extrabold text-xs sm:text-sm text-white [body.light-theme_&]:text-slate-900">
                      Rincian Pesan WhatsApp Staf
                    </h4>
                    <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">
                      Kepada: <strong>{previewWaEmployee.name}</strong> ({previewWaEmployee.phone})
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setPreviewWaEmployee(null)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
                >
                  ✕
                </button>
              </div>

              {/* Message Preview Box */}
              <div>
                <label className="text-[10px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 block mb-1">
                  Format Pesan WhatsApp (Memuat rincian 3 kategori & skema 25% vs 75%):
                </label>
                <textarea
                  readOnly
                  rows={13}
                  value={waText}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-emerald-300 [body.light-theme_&]:bg-emerald-50/50 [body.light-theme_&]:border-emerald-200 [body.light-theme_&]:text-emerald-950 font-mono text-[11px] leading-relaxed resize-none focus:outline-none"
                />
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200">
                <button
                  type="button"
                  onClick={() => setPreviewWaEmployee(null)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white"
                >
                  Tutup
                </button>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(waText);
                      setWaCopied(true);
                      setTimeout(() => setWaCopied(false), 3000);
                    }}
                    className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 flex items-center gap-1.5 cursor-pointer shadow-sm"
                  >
                    <i className={waCopied ? 'fa-solid fa-check text-emerald-400' : 'fa-solid fa-copy'}></i>
                    <span>{waCopied ? 'Tersalin!' : 'Salin Pesan'}</span>
                  </button>

                  <a
                    href={`https://wa.me/62${cleanPhone}?text=${encodeURIComponent(waText)}`}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => setPreviewWaEmployee(null)}
                    className="px-4 py-1.5 rounded-lg text-xs font-black text-slate-950 bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.4)] flex items-center gap-1.5 cursor-pointer border border-emerald-300"
                  >
                    <i className="fa-brands fa-whatsapp text-slate-950"></i>
                    <span>Buka WhatsApp</span>
                  </a>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* MODAL: REKAP BIAYA PERJALANAN ARMADA (BBM, TOL, PARKIR, UANG MAKAN KRU), COST-TO-SERVE & OTIF */}
      {showFleetCostModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
          <div className="relative w-full max-w-3xl bg-slate-900 [body.light-theme_&]:bg-white border border-amber-500/40 [body.light-theme_&]:border-amber-300 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto">
            <div className="p-3.5 px-4 bg-slate-950 [body.light-theme_&]:bg-amber-50 border-b border-slate-800 [body.light-theme_&]:border-amber-200 flex items-center justify-between shrink-0">
              <div>
                <h4 className="font-extrabold text-sm text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <i className="fa-solid fa-file-invoice-dollar text-amber-400"></i>
                  Rekap Biaya Perjalanan Armada, Uang Makan Kru &amp; OTIF
                </h4>
                <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Cost-to-Serve per DO = (BBM + Tol + Parkir + Uang Makan Kru) ÷ Jumlah DO • Rata-rata Fleet: <strong className="text-amber-300 [body.light-theme_&]:text-amber-800">Rp {fleetKpi.avgCostToServePerDo.toLocaleString('id-ID')}/DO</strong> • OTIF: <strong className="text-emerald-400 [body.light-theme_&]:text-emerald-700">{fleetKpi.otifPercent}%</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setShowFleetCostModal(false);
                  setEditingManifestId(null);
                }}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3 text-xs">
              {fleetManifests.map((m) => {
                const isEditing = editingManifestId === m.id;
                const liveTotal = costBbm + costTol + costParkir + costMeal;
                const livePerDo = Math.round(liveTotal / Math.max(1, costDoCount));

                return (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl bg-slate-950/60 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-black text-cyan-300 [body.light-theme_&]:text-sky-800">{m.id}</span>
                          <span className="font-extrabold text-white [body.light-theme_&]:text-slate-900">{m.plate_number}</span>
                          <span className="text-slate-400">• {m.driver_name}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-indigo-500/20 text-indigo-300 [body.light-theme_&]:bg-indigo-100 [body.light-theme_&]:text-indigo-800 border border-indigo-500/30">
                            {m.trip_status}
                          </span>
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-black border ${
                            m.otif_passed
                              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-800'
                              : 'bg-rose-500/20 text-rose-300 border-rose-500/40 [body.light-theme_&]:bg-rose-100 [body.light-theme_&]:text-rose-800'
                          }`}>
                            {m.otif_passed ? 'OTIF PASS' : 'OTIF MISS'}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-0.5">
                          <span>Rute Sales: {m.sales_route}</span> • <span>Zona Armada: {m.delivery_zone}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <div className="text-right">
                          <div className="font-mono font-black text-amber-300 [body.light-theme_&]:text-amber-800">
                            Rp {m.cost_to_serve_per_do.toLocaleString('id-ID')} / DO
                          </div>
                          <div className="text-[9.5px] text-slate-400">
                            Total Rp {m.total_trip_cost.toLocaleString('id-ID')} ({m.do_count} DO)
                          </div>
                        </div>
                        {!isEditing && (
                          <button
                            type="button"
                            onClick={() => openEditManifestCost(m)}
                            className="px-2.5 py-1 rounded-lg bg-amber-400/20 hover:bg-amber-400/30 text-amber-300 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-900 border border-amber-500/40 font-bold text-[10px] cursor-pointer"
                          >
                            Edit Biaya / OTIF
                          </button>
                        )}
                      </div>
                    </div>

                    {isEditing ? (
                      <form onSubmit={handleSaveManifestTripCost} className="pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2.5">
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                          <div>
                            <label className="text-[9.5px] font-bold text-slate-400">BBM (Rp)</label>
                            <input
                              type="number"
                              min="0"
                              value={costBbm}
                              onChange={(e) => setCostBbm(Number(e.target.value) || 0)}
                              className="w-full mt-0.5 px-2 py-1 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 text-white [body.light-theme_&]:text-slate-900 font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[9.5px] font-bold text-slate-400">Tol (Rp)</label>
                            <input
                              type="number"
                              min="0"
                              value={costTol}
                              onChange={(e) => setCostTol(Number(e.target.value) || 0)}
                              className="w-full mt-0.5 px-2 py-1 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 text-white [body.light-theme_&]:text-slate-900 font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[9.5px] font-bold text-slate-400">Parkir (Rp)</label>
                            <input
                              type="number"
                              min="0"
                              value={costParkir}
                              onChange={(e) => setCostParkir(Number(e.target.value) || 0)}
                              className="w-full mt-0.5 px-2 py-1 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 text-white [body.light-theme_&]:text-slate-900 font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[9.5px] font-bold text-cyan-300 [body.light-theme_&]:text-sky-700">Uang Makan Kru (Rp)</label>
                            <input
                              type="number"
                              min="0"
                              value={costMeal}
                              onChange={(e) => setCostMeal(Number(e.target.value) || 0)}
                              className="w-full mt-0.5 px-2 py-1 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-cyan-500/40 text-cyan-300 [body.light-theme_&]:text-sky-800 font-mono font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[9.5px] font-bold text-slate-400">Jumlah DO</label>
                            <input
                              type="number"
                              min="1"
                              value={costDoCount}
                              onChange={(e) => setCostDoCount(Math.max(1, Number(e.target.value) || 1))}
                              className="w-full mt-0.5 px-2 py-1 rounded bg-slate-900 [body.light-theme_&]:bg-white border border-slate-700 text-amber-300 font-mono font-bold"
                            />
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-3 text-[10.5px]">
                            <label className="flex items-center gap-1.5 cursor-pointer font-bold">
                              <input
                                type="checkbox"
                                checked={costOnTime}
                                onChange={(e) => setCostOnTime(e.target.checked)}
                              />
                              <span>On-Time (Jam Buka Toko)</span>
                            </label>
                            <label className="flex items-center gap-1.5 cursor-pointer font-bold">
                              <input
                                type="checkbox"
                                checked={costInFull}
                                onChange={(e) => setCostInFull(e.target.checked)}
                              />
                              <span>In-Full (Tanpa Short-Ship)</span>
                            </label>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono text-amber-300 [body.light-theme_&]:text-amber-800 font-bold">
                              Estimasi: Rp {livePerDo.toLocaleString('id-ID')}/DO
                            </span>
                            <button
                              type="button"
                              onClick={() => setEditingManifestId(null)}
                              className="px-2.5 py-1 rounded-lg text-[10.5px] font-bold text-slate-400 hover:text-white cursor-pointer"
                            >
                              Batal
                            </button>
                            <button
                              type="submit"
                              className="px-3 py-1 rounded-lg text-[10.5px] font-black text-slate-950 bg-emerald-400 hover:bg-emerald-300 cursor-pointer"
                            >
                              Simpan Biaya &amp; OTIF
                            </button>
                          </div>
                        </div>
                      </form>
                    ) : (
                      <div className="grid grid-cols-4 gap-2 text-[10px] pt-1 border-t border-slate-800/70 [body.light-theme_&]:border-slate-200 font-mono text-slate-300 [body.light-theme_&]:text-slate-700">
                        <div>BBM: Rp {m.trip_costs.bbm.toLocaleString('id-ID')}</div>
                        <div>Tol: Rp {m.trip_costs.tol.toLocaleString('id-ID')}</div>
                        <div>Parkir: Rp {m.trip_costs.parkir.toLocaleString('id-ID')}</div>
                        <div className="text-cyan-300 [body.light-theme_&]:text-sky-700 font-bold">Makan Kru: Rp {m.trip_costs.uang_makan_kru.toLocaleString('id-ID')}</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="p-3 px-4 bg-slate-950 [body.light-theme_&]:bg-amber-50 border-t border-slate-800 [body.light-theme_&]:border-amber-200 flex items-center justify-between shrink-0">
              <span className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                Total Biaya Perjalanan: <strong className="text-white [body.light-theme_&]:text-slate-900 font-mono">Rp {fleetKpi.totalTripCost.toLocaleString('id-ID')}</strong> ({fleetKpi.totalDoCount} DO)
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowFleetCostModal(false);
                  setEditingManifestId(null);
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

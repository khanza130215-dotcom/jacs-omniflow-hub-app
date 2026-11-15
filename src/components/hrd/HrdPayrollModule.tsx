import React from 'react';
import { HrView } from '../HrView';
import { EmployeeItem, CommissionSchemeConfig } from '../../types';

export interface EmployeePayrollDetails {
  trips: number;
  incentivePerTrip: number;
  totalRitaseIncentive: number;
  periodType: 'Upah Bulanan' | 'Upah Mingguan';
  baseSalaryPeriod: number;
  mealDaily: number;
  totalMealToday: number;
  netCommission: number;
  // BPJS Opsional
  bpjsTkEnabled: boolean;
  bpjsTkDeduction: number;
  bpjsKesEnabled: boolean;
  bpjsKesDeduction: number;
  totalBpjsDeduction: number;
  // Subtotal & Net
  grossIncome: number;
  totalTakeHome: number;
  gallons: number;
  bottles: number;
  cups: number;
}

/**
 * Kalkulasi Gaji & Insentif Bersih:
 * Total Gaji = Gaji Pokok + (Hari Hadir x Uang Makan) + (Total Rit x Tarif Rit) - Potongan BPJS Aktif
 */
export const calculateEmployeeCommissionDetails = (
  emp: EmployeeItem,
  _config?: CommissionSchemeConfig
): EmployeePayrollDetails => {
  const trips = emp.totalTripsToday ?? 0;
  const incentivePerTrip = emp.incentivePerTrip !== undefined ? emp.incentivePerTrip : (emp.ratePerTripOrGallon || 0);
  const totalRitaseIncentive = trips * incentivePerTrip;

  // Hapus persentase koli (75%/25%) dari perhitungan utama
  const netCommission = totalRitaseIncentive > 0 ? totalRitaseIncentive : (emp.dailyCommission || 0);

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

/**
 * Generator template pesan WhatsApp staf dengan rincian BPJS & Gaji Bersih
 */
export const generateStaffWhatsAppMessage = (
  emp: EmployeeItem,
  config?: CommissionSchemeConfig
): string => {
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

export interface HrdPayrollModuleProps {
  onNavigateWhatsApp?: () => void;
  commissionConfig?: CommissionSchemeConfig;
  onUpdateCommissionConfig?: (newConfig: CommissionSchemeConfig) => void;
  employees?: EmployeeItem[];
  onUpdateEmployees?: (newEmployees: EmployeeItem[]) => void;
}

export const HrdPayrollModule: React.FC<HrdPayrollModuleProps> = (props) => {
  return <HrView {...props} />;
};

export default HrdPayrollModule;

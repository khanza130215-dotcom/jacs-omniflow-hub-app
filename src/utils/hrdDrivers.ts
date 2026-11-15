import { ArmadaItem, CustomerMasterItem, EmployeeItem } from '../types';

export interface ActiveDriverArmadaOption {
  id: string;
  employeeId: string;
  driverName: string;
  armadaId?: string;
  plateNumber: string;
  vehicleType: string;
  label: string;
  isViarOrMotor: boolean;
  capacityKoli: number;
}

/**
 * Normalizes a driver name for matching across HRD employees and Armada records
 * (strips honorifics like "Pak " and parenthetical suffixes like "(Rider Viar)").
 */
export const normalizeDriverName = (name: string): string => {
  return (name || '')
    .toLowerCase()
    .replace(/\([^)]*\)/g, '')
    .replace(/\b(pak|bpk|ibu|bu|mas|bang)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
};

export const namesMatchDriver = (a: string, b: string): boolean => {
  const na = normalizeDriverName(a);
  const nb = normalizeDriverName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.includes(nb) || nb.includes(na)) return true;
  return false;
};

/**
 * Checks whether an employee role is an operational driver / rider / courier.
 */
export const isDriverRole = (role?: string): boolean => {
  const r = (role || '').toLowerCase();
  return (
    r.includes('supir') ||
    r.includes('kurir') ||
    r.includes('driver') ||
    r.includes('rider')
  );
};

/**
 * Returns only HRD employees whose attendanceStatus === 'Hadir' and role is Supir/Kurir/Driver.
 */
export const getActiveHrdDriverEmployees = (employees: EmployeeItem[]): EmployeeItem[] => {
  return employees.filter(
    (emp) => emp.attendanceStatus === 'Hadir' && isDriverRole(emp.role)
  );
};

/**
 * Builds dropdown options for drivers/armada strictly backed by employees with
 * attendanceStatus === 'Hadir' in HRD. Matches them to their Armada entry when available,
 * and includes newly added HRD drivers even if they don't have a separate ArmadaItem yet.
 */
export const getActiveHrdArmadaOptions = (
  employees: EmployeeItem[],
  armadaList: ArmadaItem[]
): ActiveDriverArmadaOption[] => {
  const activeDrivers = getActiveHrdDriverEmployees(employees);
  const options: ActiveDriverArmadaOption[] = [];
  const usedEmployeeIds = new Set<string>();

  // 1. Pair active armada units with active 'Hadir' HRD drivers
  armadaList.forEach((arm) => {
    if (arm.status === 'Servis') return;
    const matchedEmp = activeDrivers.find((emp) =>
      namesMatchDriver(arm.driverName, emp.name)
    );
    if (!matchedEmp) return;

    usedEmployeeIds.add(matchedEmp.id);
    const vType = arm.vehicleType || matchedEmp.assignedArmada || 'Armada Distribusi';
    const plate = arm.plateNumber || '-';
    const isViarOrMotor =
      vType.toLowerCase().includes('viar') ||
      vType.toLowerCase().includes('motor') ||
      vType.toLowerCase().includes('roda');

    options.push({
      id: arm.id,
      employeeId: matchedEmp.id,
      driverName: matchedEmp.name,
      armadaId: arm.id,
      plateNumber: plate,
      vehicleType: vType,
      label: `${matchedEmp.name} · ${plate} (${vType})`,
      isViarOrMotor,
      capacityKoli: arm.capacityKoli || arm.capacityGalon || (isViarOrMotor ? 25 : 100),
    });
  });

  // 2. Include any 'Hadir' HRD driver not yet linked to a row in armadaList
  activeDrivers.forEach((emp) => {
    if (usedEmployeeIds.has(emp.id)) return;
    const assignedStr = emp.assignedArmada || 'Standby Depo';
    const isViarOrMotor =
      emp.role.toLowerCase().includes('viar') ||
      emp.role.toLowerCase().includes('roda 3') ||
      assignedStr.toLowerCase().includes('viar') ||
      assignedStr.toLowerCase().includes('motor');

    options.push({
      id: emp.id,
      employeeId: emp.id,
      driverName: emp.name,
      plateNumber: assignedStr,
      vehicleType: emp.role,
      label: `${emp.name} · ${assignedStr}`,
      isViarOrMotor,
      capacityKoli: isViarOrMotor ? 25 : 100,
    });
  });

  return options;
};

/**
 * Finds the best matching customer in Master Customers by ID first,
 * then exact case-insensitive name, then partial substring match.
 */
export const findMatchingCustomer = (
  customers: CustomerMasterItem[],
  ref: { customerId?: string; customerName?: string; phone?: string }
): CustomerMasterItem | undefined => {
  if (ref.customerId) {
    const byId = customers.find((c) => c.id === ref.customerId);
    if (byId) return byId;
  }

  const nameClean = (ref.customerName || '').trim().toLowerCase();
  if (nameClean) {
    const exact = customers.find((c) => c.name.trim().toLowerCase() === nameClean);
    if (exact) return exact;
  }

  if (ref.phone) {
    const cleanPhone = ref.phone.replace(/[^0-9]/g, '');
    if (cleanPhone.length >= 6) {
      const byPhone = customers.find(
        (c) => c.phone.replace(/[^0-9]/g, '') === cleanPhone
      );
      if (byPhone) return byPhone;
    }
  }

  if (nameClean) {
    return customers.find((c) => {
      const cname = c.name.trim().toLowerCase();
      return cname.includes(nameClean) || nameClean.includes(cname);
    });
  }

  return undefined;
};

export interface CustomerCreditSummary {
  creditLimit: number;
  currentReceivable: number;
  hasCreditLimit: boolean;
  remainingLimit: number;
  usagePct: number;
  isOverLimit: boolean;
}

export const getCustomerCreditInfo = (
  customer?: CustomerMasterItem | null
): CustomerCreditSummary => {
  const creditLimit = Math.max(0, customer?.creditLimit ?? 0);
  const currentReceivable = Math.max(0, customer?.currentReceivable ?? 0);
  const hasCreditLimit = creditLimit > 0;
  const remainingLimit = hasCreditLimit ? Math.max(0, creditLimit - currentReceivable) : 0;
  const usagePct = hasCreditLimit
    ? Math.min(100, Math.round((currentReceivable / creditLimit) * 100))
    : 0;
  const isOverLimit = hasCreditLimit && currentReceivable > creditLimit;

  return {
    creditLimit,
    currentReceivable,
    hasCreditLimit,
    remainingLimit,
    usagePct,
    isOverLimit,
  };
};

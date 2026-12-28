import React, { useEffect, useState } from 'react';
import { ArmadaItem, DispatchAssignment, OrderItem } from '../types';
import { useOmniFlow } from '../context/OmniFlowContext';
import {
  checkFleetDocumentCompliance,
  computeFleetCostToServeAndOtif,
  DIST_FLEET_MANIFESTS_UPDATED_EVENT,
  DistFleetManifest,
  FLEET_DELIVERY_ZONES,
  getCachedFleetManifestsSync,
  getVehicleDeliveryZone,
  getVehicleMaxVolumeM3,
  loadFleetManifests,
  recordFleetAuditLog,
  TRIP_LIFECYCLE_STEPS,
} from '../services/fleetManifestStore';

interface ArmadaViewProps {
  armadaList: ArmadaItem[];
  onAddArmada?: (item: ArmadaItem) => void;
  onUpdateArmada?: (item: ArmadaItem) => void;
  dispatchAssignments?: Record<string, DispatchAssignment>;
  onUpdateDispatchAssignment?: (updated: DispatchAssignment) => void;
  orders?: OrderItem[];
}

export const getVehicleWeightInfo = (item: ArmadaItem): { kg: number; tonText: string } => {
  if (item.maxWeightKg && item.maxWeightKg > 0) {
    const tons = item.maxWeightKg / 1000;
    return {
      kg: item.maxWeightKg,
      tonText: `${item.maxWeightKg.toLocaleString('id-ID')} Kg (${tons.toFixed(tons % 1 === 0 ? 0 : 2)} Ton)`,
    };
  }
  const typeLower = item.vehicleType.toLowerCase();
  let kg = 1000;
  if (typeLower.includes('canter') || typeLower.includes('truk') || typeLower.includes('truck')) {
    kg = 3500;
  } else if (typeLower.includes('gran max') || typeLower.includes('granmax')) {
    kg = 1250;
  } else if (typeLower.includes('carry')) {
    kg = 1000;
  } else if (typeLower.includes('viar') || typeLower.includes('roda') || typeLower.includes('motor')) {
    kg = 500;
  } else {
    kg = Math.round((item.capacityKoli || item.capacityGalon || 25) * 20);
  }
  const tons = kg / 1000;
  return {
    kg,
    tonText: `${kg.toLocaleString('id-ID')} Kg (${tons.toFixed(tons % 1 === 0 ? 0 : 2)} Ton)`,
  };
};

export const normalizeArmadaStatus = (
  status: ArmadaItem['status']
): 'Siap Muat' | 'Dalam Pengantaran' | 'Selesai Rute' | 'Servis' => {
  if (status === 'Siap Muat' || status === 'Tersedia' || status === 'Bongkar Muat') return 'Siap Muat';
  if (status === 'Dalam Pengantaran' || status === 'Sedang Jalan') return 'Dalam Pengantaran';
  if (status === 'Selesai Rute') return 'Selesai Rute';
  return 'Servis';
};

interface MultiDropStoreStop {
  id: string;
  orderId?: string;
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  itemsDesc: string;
  koliCount: number;
  paymentStatus: string;
  emptyRetur: number;
  isCompleted?: boolean;
}

export const ArmadaView: React.FC<ArmadaViewProps> = ({
  armadaList,
  onAddArmada,
  onUpdateArmada,
  dispatchAssignments,
  onUpdateDispatchAssignment,
  orders = [],
}) => {
  const { state } = useOmniFlow();
  const [filterType, setFilterType] = useState<'Semua' | 'Mobil' | 'Viar'>('Semua');
  const [statusFilter, setStatusFilter] = useState<'Semua' | 'Siap Muat' | 'Dalam Pengantaran' | 'Selesai Rute' | 'Servis'>('Semua');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMessage, setToastMessage] = useState<string | null>(null);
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

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };
  
  // State for Add Modal
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newVehicleType, setNewVehicleType] = useState<'Motor Roda Tiga / Viar' | 'Suzuki Carry Pickup' | 'Daihatsu Gran Max' | 'Truk Mitsubishi Canter'>('Motor Roda Tiga / Viar');
  const [newPlateNumber, setNewPlateNumber] = useState('');
  const [newDriverName, setNewDriverName] = useState('');
  const [newCapacityKoli, setNewCapacityKoli] = useState<number>(25); // default 25 Koli untuk Viar
  const [newMaxWeightKg, setNewMaxWeightKg] = useState<number>(500); // 500 kg untuk Viar
  const [newMaxVolumeM3, setNewMaxVolumeM3] = useState<number>(1.8);
  const [newDeliveryZone, setNewDeliveryZone] = useState<string>(FLEET_DELIVERY_ZONES[4]);
  const [newOperatingWindow, setNewOperatingWindow] = useState<string>('07:00 - 17:00 WIB');
  const [newStnkExpiry, setNewStnkExpiry] = useState<string>('2028-06-30');
  const [newKirExpiry, setNewKirExpiry] = useState<string>('2027-12-31');
  const [newCurrentRoute, setNewCurrentRoute] = useState('Rute Pemukiman & Gang Toko Kelontong');
  const [newStatus, setNewStatus] = useState<ArmadaItem['status']>('Siap Muat');

  // State for Quick Load Edit Modal (Pusat Muat Barang / Koli)
  const [editingLoadItem, setEditingLoadItem] = useState<ArmadaItem | null>(null);
  const [tempLoadValue, setTempLoadValue] = useState<number>(0);
  const [tempEmptyLoadValue, setTempEmptyLoadValue] = useState<number>(0);
  const [tempStatusValue, setTempStatusValue] = useState<ArmadaItem['status']>('Siap Muat');

  // State for Manifest & Surat Jalan Rute Multi-Drop Modal
  const [manifestArmada, setManifestArmada] = useState<ArmadaItem | null>(null);

  // Auto-set capacity & weight recommendations based on vehicle type
  const handleVehicleTypeChange = (type: typeof newVehicleType) => {
    setNewVehicleType(type);
    if (type === 'Motor Roda Tiga / Viar') {
      setNewCapacityKoli(25);
      setNewMaxWeightKg(500);
      setNewMaxVolumeM3(1.8);
      setNewDeliveryZone(FLEET_DELIVERY_ZONES[4]);
      setNewCurrentRoute('Rute Pemukiman & Gang Toko Kelontong');
    } else if (type === 'Suzuki Carry Pickup') {
      setNewCapacityKoli(100);
      setNewMaxWeightKg(1000);
      setNewMaxVolumeM3(4.5);
      setNewDeliveryZone(FLEET_DELIVERY_ZONES[0]);
      setNewCurrentRoute('Rute Wilayah Barat & Ruko Boulevard');
    } else if (type === 'Daihatsu Gran Max') {
      setNewCapacityKoli(150);
      setNewMaxWeightKg(1250);
      setNewMaxVolumeM3(6.2);
      setNewDeliveryZone(FLEET_DELIVERY_ZONES[1]);
      setNewCurrentRoute('Rute Wilayah Timur & Pasar Induk');
    } else if (type === 'Truk Mitsubishi Canter') {
      setNewCapacityKoli(320);
      setNewMaxWeightKg(3500);
      setNewMaxVolumeM3(14.0);
      setNewDeliveryZone(FLEET_DELIVERY_ZONES[3]);
      setNewCurrentRoute('Drop Pabrik Curah & Pangkalan Besar');
    }
  };

  const handleSaveNewArmada = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPlateNumber.trim() || !newDriverName.trim()) {
      showToast('Plat nomor dan nama supir/rider wajib diisi!');
      return;
    }

    const nextId = `ARM-${String(armadaList.length + 1).padStart(2, '0')}`;
    const newItem: ArmadaItem = {
      id: nextId,
      plateNumber: newPlateNumber.trim().toUpperCase(),
      driverName: newDriverName.trim(),
      vehicleType:
        newVehicleType === 'Motor Roda Tiga / Viar'
          ? `Motor Roda Tiga / Viar (${newCapacityKoli} Koli)`
          : newVehicleType,
      capacityGalon: Number(newCapacityKoli) || 25,
      capacityKoli: Number(newCapacityKoli) || 25,
      maxWeightKg: Number(newMaxWeightKg) || 500,
      maxVolumeM3: Number(newMaxVolumeM3) || 1.8,
      deliveryZone: newDeliveryZone,
      operatingWindow: newOperatingWindow.trim() || '07:00 - 17:00 WIB',
      stnkExpiry: newStnkExpiry || undefined,
      kirExpiry: newKirExpiry || undefined,
      tripStatus: newStatus === 'Dalam Pengantaran' ? 'Departed' : newStatus === 'Selesai Rute' ? 'Completed' : 'Loading',
      currentLoad: 0,
      currentLoadKoli: 0,
      emptyGallonLoad: 0,
      status: newStatus,
      currentRoute: newCurrentRoute.trim() || 'Standby Depo Distribusi',
    };

    if (onAddArmada) {
      onAddArmada(newItem);
    }
    showToast(`Armada ${newItem.plateNumber} (${newItem.driverName}) berhasil didaftarkan!`);
    setIsAddModalOpen(false);
    // Reset
    setNewPlateNumber('');
    setNewDriverName('');
    setNewCapacityKoli(25);
    setNewMaxWeightKg(500);
    setNewMaxVolumeM3(1.8);
  };

  const handleOpenLoadModal = (item: ArmadaItem) => {
    setEditingLoadItem(item);
    const initialLoad = item.currentLoadKoli ?? item.currentLoad ?? 0;
    setTempLoadValue(initialLoad);
    setTempEmptyLoadValue(item.emptyGallonLoad || 0);
    setTempStatusValue(normalizeArmadaStatus(item.status));
  };

  // Pusat 1-Pintu Muat Barang / Koli: Status Otomatis & Kunci Manual Servis Darurat
  const handleSaveLoad = (forceStatus?: ArmadaItem['status']) => {
    if (!editingLoadItem) return;
    const maxCap = editingLoadItem.capacityKoli || editingLoadItem.capacityGalon || 25;
    const clampedLoad = Math.min(maxCap, Math.max(0, tempLoadValue));
    const clampedEmpty = Math.max(0, tempEmptyLoadValue);

    // Status diselaraskan: "Siap Muat", "Dalam Pengantaran", "Selesai Rute", atau "Servis"
    let computedStatus: ArmadaItem['status'];
    if (forceStatus) {
      computedStatus = forceStatus;
    } else if (tempStatusValue) {
      computedStatus = tempStatusValue;
    } else {
      computedStatus = clampedLoad > 0 ? 'Dalam Pengantaran' : 'Siap Muat';
    }

    const compliance = checkFleetDocumentCompliance(editingLoadItem, state.employees);
    if (compliance.isLocked && (computedStatus === 'Dalam Pengantaran' || clampedLoad > 0)) {
      showToast(`⛔ Penugasan dikunci: ${compliance.lockReasons.join(' • ')}`);
      void recordFleetAuditLog({
        actor: 'Armada Manager',
        action: 'BLOCKED_EXPIRED_DOCUMENT_LOAD',
        targetId: editingLoadItem.id,
        details: `Pemakaian armada ${editingLoadItem.plateNumber} diblokir: ${compliance.lockReasons.join('; ')}`,
      });
      return;
    }

    const updated: ArmadaItem = {
      ...editingLoadItem,
      capacityKoli: maxCap,
      currentLoad: clampedLoad,
      currentLoadKoli: clampedLoad,
      emptyGallonLoad: clampedEmpty,
      status: computedStatus,
      tripStatus:
        computedStatus === 'Dalam Pengantaran'
          ? 'Departed'
          : computedStatus === 'Selesai Rute'
          ? 'Completed'
          : 'Loading',
    };

    if (onUpdateArmada) {
      onUpdateArmada(updated);
    }
    showToast(`Muatan ${updated.plateNumber} diperbarui: ${clampedLoad} Koli (${computedStatus})`);
    setEditingLoadItem(null);
  };

  // Toggle status darurat Servis manual
  const handleToggleEmergencyServis = (item: ArmadaItem) => {
    const isCurrentlyServis = item.status === 'Servis';
    const nextStatus: ArmadaItem['status'] = isCurrentlyServis
      ? ((item.currentLoadKoli ?? item.currentLoad) > 0 ? 'Dalam Pengantaran' : 'Siap Muat')
      : 'Servis';
    const updated: ArmadaItem = { ...item, status: nextStatus };
    if (onUpdateArmada) {
      onUpdateArmada(updated);
    }
    showToast(`Status ${item.plateNumber} diubah ke: ${nextStatus}`);
  };

  // Helper untuk mendapatkan daftar pesanan toko yang dimuat untuk armada tertentu
  const getAssignedOrdersForArmada = (item: ArmadaItem): OrderItem[] => {
    return orders.filter((ord) => {
      if (ord.vehicleId && (ord.vehicleId === item.id || ord.vehicleId === item.plateNumber)) return true;
      if (ord.assignedDriverId && (ord.assignedDriverId === item.id || ord.assignedDriverId === item.driverName)) return true;
      if (ord.driver && item.driverName) {
        const driverFirst = item.driverName.toLowerCase().split(' ')[0];
        const ordDriver = ord.driver.toLowerCase();
        if (ordDriver.includes(driverFirst) || item.driverName.toLowerCase().includes(ordDriver)) return true;
      }
      return false;
    });
  };

  // Hitung muatan koli riil berdasarkan pesanan toko yang dimuat
  const getVehicleLoadData = (item: ArmadaItem) => {
    const assignedOrders = getAssignedOrdersForArmada(item);
    const ordersKoliTotal = assignedOrders.reduce((sum, ord) => sum + (ord.totalKoli || ord.totalGalon || 1), 0);
    
    // Jika ada pesanan toko terkait, gunakan ordersKoliTotal jika ada, atau muatan item
    const effectiveLoadKoli = assignedOrders.length > 0
      ? (ordersKoliTotal > 0 ? ordersKoliTotal : (item.currentLoadKoli ?? item.currentLoad ?? 0))
      : (item.currentLoadKoli ?? item.currentLoad ?? 0);

    const capacityKoli = item.capacityKoli || item.capacityGalon || 25;
    const loadPercent = Math.min(100, Math.round((effectiveLoadKoli / capacityKoli) * 100));
    const weightInfo = getVehicleWeightInfo(item);
    const estimatedWeightKg = Math.round(effectiveLoadKoli * 19); // rata-rata ~19 kg per koli / karton air / barang

    return {
      assignedOrders,
      ordersKoliTotal,
      effectiveLoadKoli,
      capacityKoli,
      loadPercent,
      weightInfo,
      estimatedWeightKg,
    };
  };

  // Filter armada
  const filteredArmada = armadaList.filter((item) => {
    const isViar =
      item.vehicleType.toLowerCase().includes('viar') ||
      item.vehicleType.toLowerCase().includes('roda') ||
      item.vehicleType.toLowerCase().includes('motor');
    if (filterType === 'Viar' && !isViar) return false;
    if (filterType === 'Mobil' && isViar) return false;

    const normStatus = normalizeArmadaStatus(item.status);
    if (statusFilter !== 'Semua' && normStatus !== statusFilter) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchPlate = item.plateNumber.toLowerCase().includes(q);
      const matchDriver = item.driverName.toLowerCase().includes(q);
      const matchRoute = item.currentRoute.toLowerCase().includes(q);
      const matchType = item.vehicleType.toLowerCase().includes(q);
      if (!matchPlate && !matchDriver && !matchRoute && !matchType) return false;
    }

    return true;
  });

  const totalMobil = armadaList.filter(
    (a) =>
      !a.vehicleType.toLowerCase().includes('viar') &&
      !a.vehicleType.toLowerCase().includes('roda') &&
      !a.vehicleType.toLowerCase().includes('motor')
  ).length;

  const totalViar = armadaList.filter(
    (a) =>
      a.vehicleType.toLowerCase().includes('viar') ||
      a.vehicleType.toLowerCase().includes('roda') ||
      a.vehicleType.toLowerCase().includes('motor')
  ).length;

  // Status counters (selaras: Siap Muat, Dalam Pengantaran, Selesai Rute, Servis)
  const countDalamPengantaran = armadaList.filter(
    (a) => a.status === 'Dalam Pengantaran' || a.status === 'Sedang Jalan'
  ).length;
  const countSiapMuat = armadaList.filter(
    (a) => a.status === 'Siap Muat' || a.status === 'Tersedia' || a.status === 'Bongkar Muat'
  ).length;
  const countSelesaiRute = armadaList.filter((a) => a.status === 'Selesai Rute').length;
  const countServis = armadaList.filter((a) => a.status === 'Servis').length;

  const totalKapasitasKoli = armadaList.reduce(
    (acc, a) => acc + (a.capacityKoli || a.capacityGalon || 25),
    0
  );
  const totalMuatanAktifKoli = armadaList.reduce(
    (acc, a) => acc + (a.currentLoadKoli ?? a.currentLoad ?? 0),
    0
  );
  const fleetKpi = computeFleetCostToServeAndOtif(fleetManifests);
  const lockedFleetCount = armadaList.filter(
    (a) => checkFleetDocumentCompliance(a, state.employees).isLocked
  ).length;

  // Helper untuk membuat daftar multi-drop toko tujuan serah terima manifest
  const getMultiDropStops = (item: ArmadaItem): MultiDropStoreStop[] => {
    const assigned = getAssignedOrdersForArmada(item);
    if (assigned.length > 0) {
      return assigned.map((ord, idx) => ({
        id: ord.id,
        orderId: ord.id,
        name: ord.customerName,
        ownerName: ord.customerName.replace(/Toko |Pangkalan |Agen |Warung /g, ''),
        phone: ord.phone || '0812-xxxx-xxxx',
        address: ord.deliveryAddress || ord.residentialDetail || `${item.currentRoute} (Titik Drop #${idx + 1})`,
        itemsDesc: ord.items || `${ord.totalKoli || ord.totalGalon} Koli Muatan Campur (Galon / Karton)`,
        koliCount: ord.totalKoli || ord.totalGalon || 1,
        paymentStatus: ord.paymentStatus || 'Tempo Bon Toko',
        emptyRetur: ord.emptyGallonsReturned ?? Math.min(ord.totalGalon || 10, item.emptyGallonLoad || 0),
        isCompleted: ord.deliveryStatus === 'SELESAI' || ord.deliveryStatus === 'Terkirim',
      }));
    }

    // Default Multi-Drop Simulation stops based on route
    const currentKoli = item.currentLoadKoli ?? item.currentLoad ?? 60;
    const isViar = item.vehicleType.toLowerCase().includes('viar') || item.vehicleType.toLowerCase().includes('roda');

    if (isViar) {
      const drop1 = Math.max(5, Math.round(currentKoli * 0.45));
      const drop2 = Math.max(5, Math.round(currentKoli * 0.35));
      const drop3 = Math.max(0, currentKoli - drop1 - drop2);
      return [
        {
          id: 'STOP-01',
          name: 'Warung Bu Endang (Kelontong)',
          ownerName: 'Ibu Endang',
          phone: '0852-9988-7711',
          address: 'Jl. Melati Gang 3 No. 12, RT 02/04',
          itemsDesc: '10 Koli Utama (Galon 19L) + 5 Karton Air Cup',
          koliCount: drop1 || 12,
          paymentStatus: 'Lunas Tunai',
          emptyRetur: 10,
        },
        {
          id: 'STOP-02',
          name: 'Toko Berkah Barokah',
          ownerName: 'Pak Wahyu',
          phone: '0813-4455-6677',
          address: 'Jl. Anggrek Ujung No. 05 (Depan Pos Ronda)',
          itemsDesc: '6 Koli Utama (Galon 19L) + 2 Karton Botol 600ml',
          koliCount: drop2 || 8,
          paymentStatus: 'Tempo Bon Toko (7 Hari)',
          emptyRetur: 6,
        },
        ...(drop3 > 0
          ? [
              {
                id: 'STOP-03',
                name: 'Kios Madinah Sembako',
                ownerName: 'Ustadz Mansur',
                phone: '0878-1122-3399',
                address: 'Gang Haji Somad No. 18',
                itemsDesc: '4 Koli Utama (Galon 19L) + 1 Karton Kemasan Pack',
                koliCount: drop3,
                paymentStatus: 'Lunas Transfer QRIS',
                emptyRetur: 4,
              },
            ]
          : []),
      ];
    }

    // Pickup / Canter Multi-Drop
    const part1 = Math.max(15, Math.round(currentKoli * 0.35));
    const part2 = Math.max(15, Math.round(currentKoli * 0.30));
    const part3 = Math.max(10, Math.round(currentKoli * 0.20));
    const part4 = Math.max(0, currentKoli - part1 - part2 - part3);

    return [
      {
        id: 'STOP-01',
        name: 'Pangkalan Berkah Sejahtera',
        ownerName: 'H. Abdul Rauf',
        phone: '0812-3456-7890',
        address: 'Jl. AP Pettarani No. 88 (Ruko Pangkalan Utama)',
        itemsDesc: '25 Koli Utama (Galon 19L) + 10 Karton Besar (Botol 600ml) + 5 Karton Kecil (Cup)',
        koliCount: part1 || 40,
        paymentStatus: 'Tempo Bon Toko (14 Hari)',
        emptyRetur: 25,
      },
      {
        id: 'STOP-02',
        name: 'Toko Berkah Rezeki Bu Siti',
        ownerName: 'Ibu Siti Khodijah',
        phone: '0857-1122-3344',
        address: 'Jl. Pengayoman No. 12, Samping Pasar Segar',
        itemsDesc: '15 Koli Utama (Galon 19L) + 5 Karton Besar + 5 Karton Kecil',
        koliCount: part2 || 25,
        paymentStatus: 'Lunas Tunai',
        emptyRetur: 15,
      },
      {
        id: 'STOP-03',
        name: 'Toko Grosir Barokah Jaya',
        ownerName: 'Bpk. Ahmad Fauzi',
        phone: '0857-4433-2211',
        address: 'Jl. Veteran Utara No. 45, Samping Alfamidi',
        itemsDesc: '10 Koli Utama (Galon 19L) + 5 Karton Besar',
        koliCount: part3 || 15,
        paymentStatus: 'Tempo Bon Toko (7 Hari)',
        emptyRetur: 10,
      },
      ...(part4 > 0
        ? [
            {
              id: 'STOP-04',
              name: 'Toko Kelontong Pak Haji Somad',
              ownerName: 'H. Somad Santoso',
              phone: '0812-8888-2911',
              address: 'Jl. Sultan Alauddin No. 72',
              itemsDesc: '10 Koli Utama (Galon 19L) + 5 Karton Kemasan Karton',
              koliCount: part4,
              paymentStatus: 'Lunas Transfer Bank',
              emptyRetur: 10,
            },
          ]
        : []),
    ];
  };

  return (
    <div className="h-full flex flex-col gap-2.5 overflow-hidden [body.light-theme_&]:text-slate-800">
      {/* Toast Alert Notification */}
      {toastMessage && (
        <div className="fixed top-4 right-4 z-50 bg-slate-900 [body.light-theme_&]:bg-white border border-emerald-400 text-white [body.light-theme_&]:text-slate-900 px-4 py-2.5 rounded-xl shadow-2xl flex items-center gap-2 text-xs font-bold animate-fadeIn">
          <i className="fa-solid fa-circle-check text-emerald-400 text-sm"></i>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Top Banner - Compact */}
      <div className="glass-panel p-2.5 px-3 rounded-xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0 shadow-sm">
        <div>
          <h3 className="text-xs sm:text-sm font-extrabold text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5 leading-none">
            <span className="w-2 h-2 rounded-full bg-amber-400"></span>
            Logistik & Ekspedisi Armada (Truk, Pickup & Motor Roda 3 Viar)
          </h3>
          <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
            Manajemen Muatan Koli / Karton, Estimasi Beban (Kg/Ton), dan Surat Jalan Multi-Drop
          </p>
        </div>

        {/* Filter Badges & Add Button */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1 bg-slate-950/70 [body.light-theme_&]:bg-slate-100 p-0.5 rounded-lg border border-slate-800 [body.light-theme_&]:border-slate-300 text-[11px] font-bold">
            <button
              onClick={() => setFilterType('Semua')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer ${
                filterType === 'Semua'
                  ? 'bg-amber-400 text-slate-950 font-black shadow-sm'
                  : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white'
              }`}
            >
              Semua ({armadaList.length})
            </button>
            <button
              onClick={() => setFilterType('Mobil')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer flex items-center gap-1 ${
                filterType === 'Mobil'
                  ? 'bg-amber-400 text-slate-950 font-black shadow-sm'
                  : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white'
              }`}
            >
              <i className="fa-solid fa-truck"></i>
              Mobil/Truk ({totalMobil})
            </button>
            <button
              onClick={() => setFilterType('Viar')}
              className={`px-2.5 py-1 rounded transition-all cursor-pointer flex items-center gap-1 ${
                filterType === 'Viar'
                  ? 'bg-emerald-400 text-slate-950 font-black shadow-sm'
                  : 'text-slate-400 [body.light-theme_&]:text-slate-600 hover:text-white'
              }`}
            >
              <i className="fa-solid fa-motorcycle"></i>
              Motor Roda 3 Viar ({totalViar})
            </button>
          </div>

          <button
            onClick={() => setIsAddModalOpen(true)}
            className="px-3 py-1 rounded-lg text-xs font-black text-slate-950 bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.35)] flex items-center gap-1.5 cursor-pointer transition-all border border-emerald-300"
          >
            <i className="fa-solid fa-plus text-xs"></i>
            <span>+ Tambah Armada / Viar</span>
          </button>
        </div>
      </div>

      {/* Summary Stat Cards - Aligned to: Siap Muat, Dalam Pengantaran, Selesai Rute, Total Koli */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
        {/* Card 1: Dalam Pengantaran */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'Dalam Pengantaran' ? 'Semua' : 'Dalam Pengantaran')}
          className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition-all duration-300 cursor-pointer ${
            statusFilter === 'Dalam Pengantaran'
              ? 'border-cyan-400 bg-cyan-950/40 ring-1 ring-cyan-400'
              : 'border-slate-700/60 bg-cyan-950/20 [body.light-theme_&]:bg-white hover:border-cyan-400 hover:shadow-[0_0_20px_rgba(6,182,212,0.45)] hover:-translate-y-0.5'
          }`}
        >
          <div className="w-8 h-8 rounded-lg bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center text-sm shadow-xs shrink-0">
            <i className="fa-solid fa-truck-fast"></i>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-bold uppercase tracking-wider truncate">
              Dalam Pengantaran
            </div>
            <div className="text-xs sm:text-sm font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono leading-tight">
              {countDalamPengantaran} Unit <span className="text-[10px] font-medium text-slate-400">({totalMuatanAktifKoli} Koli Dimuat)</span>
            </div>
          </div>
        </div>

        {/* Card 2: Siap Muat */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'Siap Muat' ? 'Semua' : 'Siap Muat')}
          className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition-all duration-300 cursor-pointer ${
            statusFilter === 'Siap Muat'
              ? 'border-emerald-400 bg-emerald-950/40 ring-1 ring-emerald-400'
              : 'border-slate-700/60 bg-emerald-950/20 [body.light-theme_&]:bg-white hover:border-emerald-400 hover:shadow-[0_0_20px_rgba(52,211,153,0.45)] hover:-translate-y-0.5'
          }`}
        >
          <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center text-sm shadow-xs shrink-0">
            <i className="fa-solid fa-boxes-packing"></i>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-bold uppercase tracking-wider truncate">
              Siap Muat
            </div>
            <div className="text-xs sm:text-sm font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono leading-tight">
              {countSiapMuat} Unit <span className="text-[10px] font-medium text-slate-400">(Standby Depo)</span>
            </div>
          </div>
        </div>

        {/* Card 3: Selesai Rute */}
        <div 
          onClick={() => setStatusFilter(statusFilter === 'Selesai Rute' ? 'Semua' : 'Selesai Rute')}
          className={`p-2.5 rounded-xl border flex items-center gap-2.5 transition-all duration-300 cursor-pointer ${
            statusFilter === 'Selesai Rute'
              ? 'border-indigo-400 bg-indigo-950/40 ring-1 ring-indigo-400'
              : 'border-slate-700/60 bg-indigo-950/20 [body.light-theme_&]:bg-white hover:border-indigo-400 hover:shadow-[0_0_20px_rgba(129,140,248,0.45)] hover:-translate-y-0.5'
          }`}
        >
          <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-400 border border-indigo-500/40 flex items-center justify-center text-sm shadow-xs shrink-0">
            <i className="fa-solid fa-flag-checkered"></i>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-bold uppercase tracking-wider truncate">
              Selesai Rute
            </div>
            <div className="text-xs sm:text-sm font-black text-indigo-400 [body.light-theme_&]:text-indigo-700 font-mono leading-tight">
              {countSelesaiRute} Unit <span className="text-[10px] font-medium text-slate-400">({countServis} Servis)</span>
            </div>
          </div>
        </div>

        {/* Card 4: Total Daya Angkut (Koli / Karton & Kg/Ton) */}
        <div className="p-2.5 rounded-xl border border-slate-700/60 bg-amber-950/20 [body.light-theme_&]:bg-white flex items-center gap-2.5 transition-all duration-300 hover:border-amber-400 hover:shadow-[0_0_20px_rgba(251,191,36,0.45)] cursor-default">
          <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center justify-center text-sm shadow-xs shrink-0">
            <i className="fa-solid fa-weight-hanging"></i>
          </div>
          <div className="min-w-0">
            <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-bold uppercase tracking-wider truncate">
              Total Daya Angkut
            </div>
            <div className="text-xs sm:text-sm font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono leading-tight">
              {totalKapasitasKoli.toLocaleString('id-ID')} Koli <span className="text-[10px] font-medium text-slate-400">({totalMobil} Truk, {totalViar} Viar)</span>
            </div>
          </div>
        </div>
      </div>

      {/* Fleet Compliance, OTIF & Cost-to-Serve Telemetry Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 shrink-0">
        <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between text-[10px]">
          <span className="text-slate-400 font-bold">Kepatuhan STNK/KIR/SIM:</span>
          <span className={`font-black ${lockedFleetCount > 0 ? 'text-rose-400' : 'text-emerald-400'}`}>
            {lockedFleetCount > 0 ? `⛔ ${lockedFleetCount} Unit Terkunci` : '✓ 100% Layak Jalan'}
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between text-[10px]">
          <span className="text-slate-400 font-bold">OTIF Pengiriman:</span>
          <span className="font-mono font-black text-emerald-400 [body.light-theme_&]:text-emerald-700">
            {fleetKpi.otifPercent}% ({fleetKpi.otifPassedCount}/{fleetKpi.totalManifests} Trip)
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between text-[10px]">
          <span className="text-slate-400 font-bold">Cost-to-Serve / DO:</span>
          <span className="font-mono font-black text-amber-300 [body.light-theme_&]:text-amber-700">
            Rp {fleetKpi.avgCostToServePerDo.toLocaleString('id-ID')}
          </span>
        </div>
        <div className="px-2.5 py-1.5 rounded-lg bg-slate-900/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between text-[10px]">
          <span className="text-slate-400 font-bold">Total Biaya Trip + Kru:</span>
          <span className="font-mono font-black text-cyan-300 [body.light-theme_&]:text-cyan-700">
            Rp {fleetKpi.totalTripCost.toLocaleString('id-ID')}
          </span>
        </div>
      </div>

      {/* Search & Status Filters Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 flex-1 min-w-[260px]">
          <div className="relative w-full sm:w-80">
            <i className="fa-solid fa-magnifying-glass absolute left-3 top-2.5 text-slate-400 text-xs"></i>
            <input
              type="text"
              placeholder="Cari plat nomor, supir/rider, atau zona..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-slate-900 border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-slate-200 [body.light-theme_&]:text-slate-800 placeholder-slate-500 focus:outline-none focus:border-amber-400"
            />
          </div>

          {/* Quick status filter pills */}
          <div className="hidden lg:flex items-center gap-1 text-[10px] font-bold">
            {(['Semua', 'Siap Muat', 'Dalam Pengantaran', 'Selesai Rute', 'Servis'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2 py-1 rounded cursor-pointer transition-all ${
                  statusFilter === st
                    ? 'bg-slate-700 text-white font-extrabold shadow-xs'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        </div>

        <div className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 font-medium">
          Menampilkan <strong className="text-white [body.light-theme_&]:text-slate-900">{filteredArmada.length}</strong> dari {armadaList.length} armada
        </div>
      </div>

      {/* Armada Cards Grid */}
      <div className="flex-1 min-h-0 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2.5 pr-0.5">
        {filteredArmada.map((item) => {
          const isViar =
            item.vehicleType.toLowerCase().includes('viar') ||
            item.vehicleType.toLowerCase().includes('roda') ||
            item.vehicleType.toLowerCase().includes('motor');
          
          const loadData = getVehicleLoadData(item);
          const normalizedStatus = normalizeArmadaStatus(item.status);
          const compliance = checkFleetDocumentCompliance(item, state.employees);
          const maxVolM3 = getVehicleMaxVolumeM3(item);
          const estVolM3 = Number((loadData.effectiveLoadKoli * 0.042).toFixed(2));
          const deliveryZone = getVehicleDeliveryZone(item);
          const activeManifest = fleetManifests.find((m) => m.vehicle_id === item.id);
          const tripStep = activeManifest?.trip_status || item.tripStatus || (
            normalizedStatus === 'Dalam Pengantaran' ? 'Departed' : normalizedStatus === 'Selesai Rute' ? 'Completed' : 'Loading'
          );

          const statusGlowClass =
            compliance.isLocked
              ? 'border-2 border-rose-500/70 shadow-[0_0_16px_rgba(244,63,94,0.2)] bg-rose-950/20 [body.light-theme_&]:bg-rose-50/40'
              : normalizedStatus === 'Dalam Pengantaran'
              ? 'border-2 border-slate-700/60 shadow-sm transition-all duration-300 hover:border-cyan-400 hover:shadow-[0_0_20px_rgba(6,182,212,0.45)] bg-cyan-950/15 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-cyan-500'
              : normalizedStatus === 'Siap Muat'
              ? 'border-2 border-slate-700/60 shadow-sm transition-all duration-300 hover:border-emerald-400 hover:shadow-[0_0_20px_rgba(52,211,153,0.45)] bg-emerald-950/15 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-emerald-500'
              : normalizedStatus === 'Selesai Rute'
              ? 'border-2 border-slate-700/60 shadow-sm transition-all duration-300 hover:border-indigo-400 hover:shadow-[0_0_20px_rgba(129,140,248,0.45)] bg-indigo-950/15 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-indigo-500'
              : 'border-2 border-slate-700/60 shadow-sm transition-all duration-300 hover:border-rose-400 hover:shadow-[0_0_20px_rgba(244,63,94,0.45)] bg-rose-950/15 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:hover:border-rose-500';

          const progressBarHoverGlow =
            normalizedStatus === 'Siap Muat'
              ? 'hover:border-emerald-400 hover:shadow-[0_0_16px_rgba(52,211,153,0.5)]'
              : normalizedStatus === 'Dalam Pengantaran'
              ? 'hover:border-cyan-400 hover:shadow-[0_0_16px_rgba(6,182,212,0.5)]'
              : normalizedStatus === 'Selesai Rute'
              ? 'hover:border-indigo-400 hover:shadow-[0_0_16px_rgba(129,140,248,0.5)]'
              : 'hover:border-rose-400 hover:shadow-[0_0_16px_rgba(244,63,94,0.5)]';

          return (
            <div
              key={item.id}
              className={`glass-panel rounded-xl p-3 flex flex-col justify-between transition-all ${statusGlowClass}`}
            >
              <div>
                {/* Header Kartu: Plat Nomor, Jenis Kendaraan, Batas Beban Kg/Ton & Volume m³ */}
                <div className="flex items-start justify-between pb-2 mb-2 border-b border-slate-800/80 [body.light-theme_&]:border-slate-200 gap-2">
                  <div className="flex items-center gap-2">
                    <div
                      className={`w-9 h-9 rounded-lg flex items-center justify-center text-sm border shrink-0 ${
                        compliance.isLocked
                          ? 'bg-rose-500/20 text-rose-400 border-rose-500/40'
                          : isViar
                          ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:bg-emerald-100'
                          : 'bg-amber-500/15 text-amber-400 border-amber-500/30 [body.light-theme_&]:text-amber-700 [body.light-theme_&]:bg-amber-100'
                      }`}
                    >
                      <i className={isViar ? 'fa-solid fa-motorcycle text-base' : 'fa-solid fa-truck-moving'}></i>
                    </div>
                    <div>
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 font-mono tracking-wide">
                          {item.plateNumber}
                        </span>
                        {compliance.isLocked ? (
                          <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-rose-500/25 text-rose-300 border border-rose-500/50">
                            ⛔ LOCKED: Dokumen Kedaluwarsa
                          </span>
                        ) : (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-800 border border-emerald-500/30">
                            ✓ STNK/KIR/SIM Aktif
                          </span>
                        )}
                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-900 border border-amber-500/30 flex items-center gap-1">
                          <i className="fa-solid fa-weight-hanging text-[8px]"></i>
                          {loadData.weightInfo.kg.toLocaleString('id-ID')} Kg • {maxVolM3} m³
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500 font-medium">
                        {item.vehicleType}
                      </div>
                    </div>
                  </div>

                  {/* Status Jalan Armada & Trip Lifecycle */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {item.status === 'Servis' ? (
                      <div className="flex items-center gap-1">
                        <span className="px-2 py-0.5 rounded text-[9.5px] font-black bg-rose-500/20 text-rose-300 border border-rose-500/40 flex items-center gap-1 shadow-xs">
                          <i className="fa-solid fa-wrench text-rose-400"></i>
                          <span>🔧 Servis</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleEmergencyServis(item)}
                          className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 cursor-pointer"
                          title="Kembalikan armada ke mode Siap Muat"
                        >
                          Selesai
                        </button>
                      </div>
                    ) : normalizedStatus === 'Dalam Pengantaran' ? (
                      <span className="px-2 py-0.5 rounded text-[9.5px] font-black bg-sky-500/20 text-sky-300 border border-sky-500/40 flex items-center gap-1 shadow-xs">
                        <span className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse"></span>
                        <span>🚚 {tripStep}</span>
                      </span>
                    ) : normalizedStatus === 'Selesai Rute' ? (
                      <span className="px-2 py-0.5 rounded text-[9.5px] font-black bg-indigo-500/20 text-indigo-300 border border-indigo-500/40 flex items-center gap-1 shadow-xs">
                        <i className="fa-solid fa-flag-checkered text-indigo-400"></i>
                        <span>🏁 Completed</span>
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[9.5px] font-black bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 flex items-center gap-1 shadow-xs">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                        <span>✅ {tripStep}</span>
                      </span>
                    )}

                    {item.status !== 'Servis' && (
                      <button
                        type="button"
                        onClick={() => handleToggleEmergencyServis(item)}
                        className="px-1.5 py-0.5 rounded text-[9px] font-bold text-slate-400 hover:text-rose-400 border border-transparent hover:border-rose-500/30 hover:bg-rose-500/10 cursor-pointer transition-all"
                        title="Kunci status darurat jika armada rusak / masuk bengkel"
                      >
                        🔧 Servis
                      </button>
                    )}
                  </div>
                </div>

                {/* Lock Alert Banner jika STNK/KIR/SIM Kedaluwarsa */}
                {compliance.isLocked && (
                  <div className="mb-2 px-2.5 py-1.5 rounded-lg bg-rose-950/60 [body.light-theme_&]:bg-rose-100 border border-rose-500/50 text-[10px] text-rose-200 [body.light-theme_&]:text-rose-900 font-bold">
                    ⛔ Kunci Otomatis Aktif: {compliance.lockReasons.join(' • ')}
                  </div>
                )}

                {/* Info Driver, Zona Armada & Kepatuhan Dokumen */}
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 [body.light-theme_&]:text-slate-500">
                      {isViar ? 'Rider Viar:' : 'Supir Penanggung Jawab:'}
                    </span>
                    <span className="font-bold text-slate-200 [body.light-theme_&]:text-slate-800 flex items-center gap-1">
                      <i className={isViar ? 'fa-solid fa-id-badge text-emerald-400 text-[10px]' : 'fa-solid fa-user text-amber-400 text-[10px]'}></i>
                      {item.driverName}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 [body.light-theme_&]:text-slate-500 shrink-0">Zona Pengiriman Armada:</span>
                    <span className="font-bold text-indigo-300 [body.light-theme_&]:text-indigo-700 text-right truncate max-w-[230px]" title={deliveryZone}>
                      {deliveryZone}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <span className="text-slate-400 [body.light-theme_&]:text-slate-500 shrink-0">Jam Operasional / Rute:</span>
                    <span className="font-medium text-cyan-400 [body.light-theme_&]:text-cyan-700 text-right truncate max-w-[230px]" title={item.currentRoute}>
                      {item.operatingWindow || '07:00 - 17:00 WIB'} • {item.currentRoute}
                    </span>
                  </div>

                  {/* STNK / KIR / SIM Expiry Strip */}
                  <div className="grid grid-cols-3 gap-1 text-[9.5px] pt-0.5">
                    <div className={`px-1.5 py-0.5 rounded border text-center font-mono ${compliance.stnk.status === 'EXPIRED' ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 font-bold' : 'bg-slate-900/60 [body.light-theme_&]:bg-slate-100 border-slate-800 [body.light-theme_&]:border-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700'}`}>
                      STNK: {item.stnkExpiry || '-'}
                    </div>
                    <div className={`px-1.5 py-0.5 rounded border text-center font-mono ${compliance.kir.status === 'EXPIRED' ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 font-bold' : 'bg-slate-900/60 [body.light-theme_&]:bg-slate-100 border-slate-800 [body.light-theme_&]:border-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700'}`}>
                      KIR: {item.kirExpiry || '-'}
                    </div>
                    <div className={`px-1.5 py-0.5 rounded border text-center font-mono ${compliance.sim.status === 'EXPIRED' ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 font-bold' : 'bg-slate-900/60 [body.light-theme_&]:bg-slate-100 border-slate-800 [body.light-theme_&]:border-slate-200 text-slate-300 [body.light-theme_&]:text-slate-700'}`}>
                      SIM: {compliance.matchedDriver?.driverLicenseExpiry || '-'}
                    </div>
                  </div>

                  {/* Trip Lifecycle Stepper Mini */}
                  <div className="flex items-center gap-0.5 pt-0.5">
                    {TRIP_LIFECYCLE_STEPS.map((st, idx) => {
                      const activeIdx = TRIP_LIFECYCLE_STEPS.indexOf(tripStep);
                      const passed = idx <= activeIdx;
                      return (
                        <div
                          key={st}
                          className={`flex-1 py-0.5 text-center rounded text-[8.5px] font-bold border ${
                            passed
                              ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200 [body.light-theme_&]:bg-cyan-100 [body.light-theme_&]:text-cyan-900'
                              : 'bg-slate-900/40 border-slate-800/70 text-slate-500 [body.light-theme_&]:bg-slate-100'
                          }`}
                        >
                          {st}
                        </div>
                      );
                    })}
                  </div>

                  {/* Indikator Muatan Koli, Berat Kg & Volume m³ */}
                  <div className={`pt-1 bg-slate-950/40 [body.light-theme_&]:bg-slate-100/70 p-2 rounded-lg border border-slate-800/80 [body.light-theme_&]:border-slate-200 transition-all duration-300 ${progressBarHoverGlow}`}>
                    <div className="flex justify-between items-center text-[10px] mb-1 font-bold">
                      <span className="text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1">
                        <i className="fa-solid fa-boxes-packing text-cyan-400"></i>
                        <span>Kapasitas 3D (Koli · Kg · m³):</span>
                      </span>
                      <span className="text-white [body.light-theme_&]:text-slate-900 font-mono">
                        {loadData.effectiveLoadKoli}/{loadData.capacityKoli} Koli ({loadData.loadPercent}%)
                      </span>
                    </div>

                    {/* Progress Bar Keterisian Muatan Koli */}
                    <div className="w-full h-2.5 bg-slate-900 [body.light-theme_&]:bg-slate-300 rounded-full overflow-hidden border border-slate-800 [body.light-theme_&]:border-slate-300 transition-all duration-300">
                      <div
                        className={`h-full rounded-full transition-all duration-300 shadow-sm ${
                          normalizedStatus === 'Dalam Pengantaran'
                            ? 'bg-gradient-to-r from-cyan-500 to-blue-400'
                            : normalizedStatus === 'Siap Muat'
                            ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
                            : normalizedStatus === 'Selesai Rute'
                            ? 'bg-gradient-to-r from-indigo-500 to-purple-400'
                            : 'bg-gradient-to-r from-rose-500 to-rose-400'
                        }`}
                        style={{ width: `${loadData.loadPercent}%` }}
                      ></div>
                    </div>

                    <div className="flex justify-between items-center text-[9px] text-slate-400 [body.light-theme_&]:text-slate-500 mt-1.5 flex-wrap gap-1">
                      <span>
                        Berat: <strong className="text-slate-200 [body.light-theme_&]:text-slate-700">{loadData.estimatedWeightKg.toLocaleString('id-ID')}/{loadData.weightInfo.kg.toLocaleString('id-ID')} Kg</strong> • Vol: <strong className="text-slate-200 [body.light-theme_&]:text-slate-700">{estVolM3}/{maxVolM3} m³</strong>
                      </span>
                      {activeManifest ? (
                        <span className="text-amber-300 [body.light-theme_&]:text-amber-800 font-bold bg-amber-500/15 px-1.5 py-0.5 rounded">
                          Rp {activeManifest.cost_to_serve_per_do.toLocaleString('id-ID')}/DO • {activeManifest.otif_passed ? 'OTIF OK' : 'OTIF MISS'}
                        </span>
                      ) : (
                        <span className="text-cyan-400 [body.light-theme_&]:text-cyan-700 font-bold bg-cyan-500/10 [body.light-theme_&]:bg-cyan-100 px-1.5 py-0.5 rounded">
                          {loadData.assignedOrders.length > 0 ? `${loadData.assignedOrders.length} Toko Terjadwal` : 'Rute Siap Muat'}
                        </span>
                      )}
                    </div>

                    {/* Retur / Tabung Kosong Armada */}
                    <div className="mt-1.5 pt-1.5 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200 flex items-center justify-between text-[9.5px]">
                      <span className="text-amber-400 [body.light-theme_&]:text-amber-700 font-bold flex items-center gap-1">
                        <i className="fa-solid fa-arrows-rotate text-[8.5px]"></i>
                        <span>Koli / Tabung Retur Ditarik:</span>
                      </span>
                      <span className="font-mono font-black text-amber-300 [body.light-theme_&]:text-amber-800 bg-amber-500/15 [body.light-theme_&]:bg-amber-100 px-1.5 py-0.2 rounded border border-amber-500/30">
                        {item.emptyGallonLoad || 0} Koli / Tabung (Siap Setor Depo)
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Card Footer Actions: [Muat Barang / Koli] & [Cetak Manifest & Surat Jalan Rute] */}
              <div className="mt-2.5 pt-2 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-1.5">
                <span className="text-[9.5px] text-slate-500 font-mono">ID: {item.id}</span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {/* Cetak Manifest & Surat Jalan Rute Multi-Drop */}
                  <button
                    onClick={() => setManifestArmada(item)}
                    className="px-2.5 py-1.5 rounded-lg text-[11px] font-black text-slate-900 bg-amber-400 hover:bg-amber-300 shadow-[0_0_10px_rgba(251,191,36,0.35)] cursor-pointer flex items-center gap-1.5 transition-all active:scale-95 border border-amber-300"
                    title="Buka & Cetak Manifest Muatan serta Surat Jalan Rute Multi-Drop"
                  >
                    <i className="fa-solid fa-file-invoice"></i>
                    <span>Manifest & Surat Jalan</span>
                  </button>

                  {/* Tombol [Muat Barang / Koli] */}
                  <button
                    onClick={() => {
                      if (compliance.isLocked) {
                        showToast(`⛔ Armada ${item.plateNumber} terkunci: ${compliance.lockReasons.join(' • ')}`);
                        return;
                      }
                      handleOpenLoadModal(item);
                    }}
                    className={`px-3 py-1.5 rounded-lg text-xs font-black flex items-center gap-1.5 transition-all ${
                      compliance.isLocked
                        ? 'bg-rose-950/60 text-rose-300 border border-rose-500/40 cursor-not-allowed'
                        : 'text-slate-950 bg-gradient-to-r from-cyan-400 to-teal-300 hover:from-cyan-300 hover:to-teal-200 shadow-[0_0_12px_rgba(6,182,212,0.4)] cursor-pointer active:scale-95'
                    }`}
                    title={compliance.isLocked ? compliance.lockReasons.join(' • ') : 'Pusat Muat Barang / Koli: Atur muatan koli isi & tabung kosong retur'}
                  >
                    <i className={compliance.isLocked ? 'fa-solid fa-lock' : 'fa-solid fa-boxes-packing'}></i>
                    <span>{compliance.isLocked ? 'Terkunci STNK/KIR/SIM' : 'Muat Barang / Koli'}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* ======================================================== */}
      {/* MODAL 1: CETAK MANIFEST & SURAT JALAN RUTE (MULTI-DROP) */}
      {/* ======================================================== */}
      {manifestArmada && (() => {
        const stops = getMultiDropStops(manifestArmada);
        const totalKoliStops = stops.reduce((sum, s) => sum + s.koliCount, 0);
        const totalReturStops = stops.reduce((sum, s) => sum + s.emptyRetur, 0);
        const weightInfo = getVehicleWeightInfo(manifestArmada);
        const manifestNumber = `SJ-MAN/${manifestArmada.id}/${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`;
        const todayFormatted = new Date().toLocaleDateString('id-ID', {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        });

        const handleSendWaManifest = () => {
          const text = `*JACS DEPOHUB - MANIFEST SURAT JALAN RUTE MULTI-DROP*
📋 No. Manifest: *${manifestNumber}*
📅 Tanggal: ${todayFormatted}
🚚 Armada: *${manifestArmada.plateNumber}* (${manifestArmada.vehicleType})
👤 Supir/Rider: *${manifestArmada.driverName}*
🛣️ Rute Distribusi: *${manifestArmada.currentRoute}*
⚖️ Batas Beban: *${weightInfo.tonText}*
📦 *TOTAL MUATAN: ${totalKoliStops} KOLI / KARTON* (${stops.length} Titik Drop Toko)
🔄 *Total Target Retur Kosong:* ${totalReturStops} Koli / Tabung

*RINCIAN DAFTAR TOKO TUJUAN SERAH TERIMA:*
${stops
  .map(
    (s, idx) =>
      `${idx + 1}. *${s.name}* (${s.ownerName})
   📍 Alamat: ${s.address}
   📞 Telp: ${s.phone}
   📦 Muatan: *${s.koliCount} Koli* (${s.itemsDesc})
   💰 Status: ${s.paymentStatus}
   🔄 Retur Kosong: ${s.emptyRetur} Koli/Tabung`
  )
  .join('\n\n')}

⚠️ *Petunjuk Serah Terima:*
1. Hitung fisik barang bersama checker/pemilik toko.
2. Bubuhkan paraf & cap toko pada lembar Surat Jalan resmi.
3. Laporkan kendala rute segera ke Koordinator Depo. Selamat bertugas!`;

          window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`, '_blank');
        };

        const handlePrint = () => {
          window.print();
        };

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
            {/* CSS Print Styles khusus untuk lembar A4 Surat Jalan */}
            <style>{`
              @media print {
                body * {
                  visibility: hidden;
                }
                #manifest-print-container, #manifest-print-container * {
                  visibility: visible;
                }
                #manifest-print-container {
                  position: fixed;
                  left: 0;
                  top: 0;
                  width: 100%;
                  height: auto;
                  margin: 0;
                  padding: 15mm;
                  background: white !important;
                  color: black !important;
                  box-shadow: none !important;
                  border: none !important;
                  z-index: 9999999;
                }
                .no-print {
                  display: none !important;
                }
              }
            `}</style>

            <div className="relative w-full max-w-4xl bg-slate-900 [body.light-theme_&]:bg-white border border-amber-400/40 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto">
              {/* Modal Control Header (No Print) */}
              <div className="p-3 px-4 bg-slate-950 [body.light-theme_&]:bg-amber-50/80 border-b border-slate-800 [body.light-theme_&]:border-amber-200 flex items-center justify-between shrink-0 no-print">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-amber-500/20 text-amber-400 flex items-center justify-center text-sm border border-amber-500/40">
                    <i className="fa-solid fa-file-invoice"></i>
                  </div>
                  <div>
                    <h3 className="font-extrabold text-xs sm:text-sm text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                      Surat Jalan Gabungan & Manifest Muatan Rute Multi-Drop
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 [body.light-theme_&]:text-amber-900 font-bold border border-amber-500/30">
                        {manifestNumber}
                      </span>
                    </h3>
                    <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                      Rangkuman resmi muatan koli/karton toko, rute antar, dan serah terima driver
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSendWaManifest}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold text-emerald-950 bg-emerald-400 hover:bg-emerald-300 cursor-pointer flex items-center gap-1.5 shadow-sm transition-all"
                    title="Kirim salinan manifest digital ke WhatsApp supir"
                  >
                    <i className="fa-brands fa-whatsapp text-sm"></i>
                    <span>Kirim WA Driver</span>
                  </button>

                  <button
                    type="button"
                    onClick={handlePrint}
                    className="px-3 py-1.5 rounded-lg text-xs font-black text-slate-950 bg-amber-400 hover:bg-amber-300 cursor-pointer flex items-center gap-1.5 shadow-sm transition-all"
                    title="Cetak Surat Jalan & Manifest (Format Cetak Kertas A4)"
                  >
                    <i className="fa-solid fa-print"></i>
                    <span>Cetak Lembar Manifest (A4)</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setManifestArmada(null)}
                    className="w-8 h-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white bg-slate-800 hover:bg-slate-700 cursor-pointer text-sm"
                  >
                    ✕
                  </button>
                </div>
              </div>

              {/* Printable Document Body */}
              <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-xs" id="manifest-print-container">
                {/* Official Letterhead (Kop Surat Resmi Depo) */}
                <div className="border-b-2 border-slate-700 [body.light-theme_&]:border-slate-800 pb-3 flex items-start justify-between">
                  <div>
                    <h1 className="text-base sm:text-lg font-black tracking-wider text-white [body.light-theme_&]:text-slate-900 leading-tight">
                      JACS DEPOHUB • LOGISTIK & DISTRIBUSI FMCG
                    </h1>
                    <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                      Depo Distribusi Utama Air Minum Dalam Kemasan (AMDK), Grosir Karton & Sembako
                    </p>
                    <p className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-500 font-mono">
                      Operasional Depo: 07.00 - 17.00 WITA • Hotline Ekspedisi: 0812-3456-7890
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="inline-block px-3 py-1 bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider rounded-md border border-amber-300">
                      SURAT JALAN & MANIFEST RUTE
                    </div>
                    <div className="text-[10px] font-mono font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mt-1">
                      No: {manifestNumber}
                    </div>
                    <div className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-500">
                      Tanggal: {todayFormatted}
                    </div>
                  </div>
                </div>

                {/* Info Parameter Armada & Rute Ekspedisi */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-3 rounded-xl bg-slate-950/70 [body.light-theme_&]:bg-slate-50 border border-slate-800 [body.light-theme_&]:border-slate-300 text-[11px]">
                  <div>
                    <span className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-500 block uppercase font-bold">
                      Plat Nomor Armada
                    </span>
                    <strong className="text-white [body.light-theme_&]:text-slate-900 font-mono text-xs">
                      {manifestArmada.plateNumber}
                    </strong>
                    <span className="text-[9.5px] text-slate-400 block">{manifestArmada.vehicleType}</span>
                  </div>

                  <div>
                    <span className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-500 block uppercase font-bold">
                      Supir / Rider Bertugas
                    </span>
                    <strong className="text-white [body.light-theme_&]:text-slate-900 text-xs flex items-center gap-1">
                      <i className="fa-solid fa-user-check text-emerald-400 text-[10px]"></i>
                      {manifestArmada.driverName}
                    </strong>
                    <span className="text-[9.5px] text-slate-400 block">ID: {manifestArmada.id}</span>
                  </div>

                  <div>
                    <span className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-500 block uppercase font-bold">
                      Kapasitas & Beban Maksimal
                    </span>
                    <strong className="text-amber-400 [body.light-theme_&]:text-amber-700 text-xs font-mono">
                      {manifestArmada.capacityKoli || manifestArmada.capacityGalon} Koli
                    </strong>
                    <span className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600 block">
                      Beban: {weightInfo.tonText}
                    </span>
                  </div>

                  <div>
                    <span className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-500 block uppercase font-bold">
                      Rute Multi-Drop
                    </span>
                    <strong className="text-cyan-400 [body.light-theme_&]:text-cyan-800 text-xs block truncate" title={manifestArmada.currentRoute}>
                      {manifestArmada.currentRoute}
                    </strong>
                    <span className="text-[9.5px] text-slate-400 block">
                      Status: <span className="font-bold text-white [body.light-theme_&]:text-slate-800">{normalizeArmadaStatus(manifestArmada.status)}</span>
                    </span>
                  </div>
                </div>

                {/* Kapsul Ringkasan Muatan Per Rute Toko */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded-lg bg-cyan-950/30 [body.light-theme_&]:bg-sky-50 border border-cyan-500/30 [body.light-theme_&]:border-sky-200">
                    <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 block uppercase">
                      Total Koli / Karton Muatan
                    </span>
                    <span className="text-sm font-black text-cyan-400 [body.light-theme_&]:text-cyan-700 font-mono">
                      {totalKoliStops} Koli / Karton
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-amber-950/30 [body.light-theme_&]:bg-amber-50 border border-amber-500/30 [body.light-theme_&]:border-amber-200">
                    <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 block uppercase">
                      Estimasi Beban Muatan
                    </span>
                    <span className="text-sm font-black text-amber-400 [body.light-theme_&]:text-amber-700 font-mono">
                      ~{Math.round(totalKoliStops * 19).toLocaleString('id-ID')} Kg
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-emerald-950/30 [body.light-theme_&]:bg-emerald-50 border border-emerald-500/30 [body.light-theme_&]:border-emerald-200">
                    <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 block uppercase">
                      Titik Serah Terima Toko
                    </span>
                    <span className="text-sm font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 font-mono">
                      {stops.length} Toko / Outlet
                    </span>
                  </div>

                  <div className="p-2.5 rounded-lg bg-purple-950/30 [body.light-theme_&]:bg-purple-50 border border-purple-500/30 [body.light-theme_&]:border-purple-200">
                    <span className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600 block uppercase">
                      Target Retur Tabung/Koli
                    </span>
                    <span className="text-sm font-black text-purple-400 [body.light-theme_&]:text-purple-700 font-mono">
                      {totalReturStops} Koli / Tabung
                    </span>
                  </div>
                </div>

                {/* Rincian Tabel Multi-Drop Rute Toko */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <h4 className="text-xs font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                      <i className="fa-solid fa-list-check text-amber-400"></i>
                      <span>Daftar Toko Tujuan Serah Terima (Urutan Drop Singgah):</span>
                    </h4>
                    <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                      Wajib diperiksa bersama pihak penerima sebelum paraf serah terima
                    </span>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300">
                    <table className="w-full text-left border-collapse text-[11px]">
                      <thead className="bg-slate-950 [body.light-theme_&]:bg-slate-100 text-slate-400 [body.light-theme_&]:text-slate-700 border-b border-slate-800 [body.light-theme_&]:border-slate-300 font-extrabold uppercase text-[9.5px]">
                        <tr>
                          <th className="py-2 px-2 text-center w-10">Drop</th>
                          <th className="py-2 px-3">Toko / Outlet Tujuan</th>
                          <th className="py-2 px-3">Alamat & Kontak</th>
                          <th className="py-2 px-3">Rincian Muatan (Koli Utama & Karton)</th>
                          <th className="py-2 px-2.5 text-center">Jumlah Koli</th>
                          <th className="py-2 px-2.5 text-center">Status Bayar</th>
                          <th className="py-2 px-2.5 text-center">Target Retur</th>
                          <th className="py-2 px-3 text-center w-28">Paraf & Cap Toko</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/60 [body.light-theme_&]:divide-slate-200 text-slate-200 [body.light-theme_&]:text-slate-800">
                        {stops.map((stop, idx) => (
                          <tr key={stop.id} className="hover:bg-slate-800/20 [body.light-theme_&]:hover:bg-slate-50">
                            <td className="py-2.5 px-2 text-center font-mono font-bold text-amber-400 [body.light-theme_&]:text-amber-700">
                              #{idx + 1}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-bold text-white [body.light-theme_&]:text-slate-900">{stop.name}</div>
                              <div className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600">PIC: {stop.ownerName}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="text-[10px] text-slate-300 [body.light-theme_&]:text-slate-700 max-w-[200px] line-clamp-2">
                                {stop.address}
                              </div>
                              <div className="text-[9px] font-mono text-cyan-400 [body.light-theme_&]:text-cyan-700">{stop.phone}</div>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="font-medium text-slate-300 [body.light-theme_&]:text-slate-700">
                                {stop.itemsDesc}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono font-black text-xs text-white [body.light-theme_&]:text-slate-900 bg-slate-950/40 [body.light-theme_&]:bg-slate-100">
                              {stop.koliCount} Koli
                            </td>
                            <td className="py-2.5 px-2.5 text-center">
                              <span
                                className={`text-[9.5px] font-extrabold px-1.5 py-0.5 rounded ${
                                  stop.paymentStatus.toLowerCase().includes('lunas')
                                    ? 'bg-emerald-500/20 text-emerald-400 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-800 border border-emerald-500/30'
                                    : 'bg-amber-500/20 text-amber-300 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-900 border border-amber-500/30'
                                }`}
                              >
                                {stop.paymentStatus}
                              </span>
                            </td>
                            <td className="py-2.5 px-2.5 text-center font-mono text-xs font-bold text-amber-300 [body.light-theme_&]:text-amber-800">
                              {stop.emptyRetur} Koli
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <div className="h-10 border border-dashed border-slate-700 [body.light-theme_&]:border-slate-300 rounded flex items-center justify-center text-[9px] text-slate-500 italic bg-slate-950/20 [body.light-theme_&]:bg-slate-50">
                                (Tanda Tangan Toko)
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      {/* Total Koli / Karton Per Rute Toko */}
                      <tfoot className="bg-slate-950 [body.light-theme_&]:bg-slate-100 font-extrabold border-t-2 border-slate-700 [body.light-theme_&]:border-slate-300 text-xs">
                        <tr>
                          <td colSpan={4} className="py-2.5 px-3 text-right uppercase text-slate-300 [body.light-theme_&]:text-slate-700">
                            TOTAL KOLI / KARTON PER RUTE TOKO:
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono text-sm text-cyan-400 [body.light-theme_&]:text-cyan-800 bg-cyan-950/40 [body.light-theme_&]:bg-sky-100">
                            {totalKoliStops} Koli
                          </td>
                          <td className="py-2.5 px-2.5 text-center text-[10px] text-slate-400">
                            {stops.length} Titik Drop
                          </td>
                          <td className="py-2.5 px-2.5 text-center font-mono text-amber-400 [body.light-theme_&]:text-amber-800">
                            {totalReturStops} Koli
                          </td>
                          <td className="py-2.5 px-3 text-center text-[9.5px] text-slate-400">
                            Serah Terima Sah
                          </td>
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Kolom Tanda Tangan Serah Terima Driver, Toko, & Gudang */}
                <div className="pt-3 border-t border-slate-800 [body.light-theme_&]:border-slate-300">
                  <h5 className="text-[10px] font-black text-slate-400 [body.light-theme_&]:text-slate-600 uppercase tracking-wider mb-2">
                    KOLOM TANDA TANGAN SERAH TERIMA LOGISTIK & DISTRIBUSI (4 PIHAK)
                  </h5>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                    {/* 1. Staf Gudang & Checker Koli */}
                    <div className="p-3 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300 bg-slate-950/40 [body.light-theme_&]:bg-slate-50 flex flex-col justify-between h-28">
                      <div className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                        Disiapkan & Dihitung Oleh:
                        <div className="text-[9px] text-slate-500">Staf Gudang & Checker Koli</div>
                      </div>
                      <div className="text-[10px] font-bold text-white [body.light-theme_&]:text-slate-900 border-t border-slate-800 [body.light-theme_&]:border-slate-300 pt-1">
                        ( Joko Prabowo / Checker )
                      </div>
                    </div>

                    {/* 2. Supir / Rider Armada */}
                    <div className="p-3 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300 bg-slate-950/40 [body.light-theme_&]:bg-slate-50 flex flex-col justify-between h-28">
                      <div className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                        Dibawa & Diserahkan Oleh:
                        <div className="text-[9px] text-slate-500">Supir / Rider Ekspedisi</div>
                      </div>
                      <div className="text-[10px] font-bold text-white [body.light-theme_&]:text-slate-900 border-t border-slate-800 [body.light-theme_&]:border-slate-300 pt-1">
                        ( {manifestArmada.driverName} )
                      </div>
                    </div>

                    {/* 3. Toko / Pangkalan Penerima */}
                    <div className="p-3 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300 bg-slate-950/40 [body.light-theme_&]:bg-slate-50 flex flex-col justify-between h-28">
                      <div className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                        Diterima Lengkap & Sesuai:
                        <div className="text-[9px] text-slate-500">Perwakilan Toko / Outlet</div>
                      </div>
                      <div className="text-[10px] font-bold text-white [body.light-theme_&]:text-slate-900 border-t border-slate-800 [body.light-theme_&]:border-slate-300 pt-1">
                        ( Cap Toko & Tanda Tangan )
                      </div>
                    </div>

                    {/* 4. Koordinator Logistik Depo */}
                    <div className="p-3 rounded-xl border border-slate-800 [body.light-theme_&]:border-slate-300 bg-slate-950/40 [body.light-theme_&]:bg-slate-50 flex flex-col justify-between h-28">
                      <div className="text-[9.5px] font-bold text-slate-400 [body.light-theme_&]:text-slate-600">
                        Disetujui & Divalidasi Oleh:
                        <div className="text-[9px] text-slate-500">Koordinator Depo / Kasir</div>
                      </div>
                      <div className="text-[10px] font-bold text-white [body.light-theme_&]:text-slate-900 border-t border-slate-800 [body.light-theme_&]:border-slate-300 pt-1">
                        ( Supervisor Logistik Depo )
                      </div>
                    </div>
                  </div>
                </div>

                {/* Footer Ketentuan Resmi */}
                <div className="text-[9px] text-slate-500 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200 pt-2 flex items-center justify-between">
                  <span>
                    ✓ Dokumen ini sah sebagai tanda terima penyerahan barang resmi dan bukti pertanggungjawaban muatan koli rute antar.
                  </span>
                  <span className="font-mono">Dicetak: {new Date().toLocaleTimeString('id-ID')} WITA</span>
                </div>
              </div>

              {/* Modal Footer Controls (No Print) */}
              <div className="p-3 px-4 bg-slate-950 [body.light-theme_&]:bg-amber-50/80 border-t border-slate-800 [body.light-theme_&]:border-amber-200 flex items-center justify-between shrink-0 no-print">
                <span className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Total Rute: <strong>{stops.length} Drop Toko</strong> • <strong>{totalKoliStops} Koli / Karton</strong>
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setManifestArmada(null)}
                    className="px-4 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                  >
                    Tutup
                  </button>

                  <button
                    type="button"
                    onClick={handlePrint}
                    className="px-4 py-2 rounded-xl text-xs font-black text-slate-950 bg-amber-400 hover:bg-amber-300 shadow-md flex items-center gap-1.5 cursor-pointer border border-amber-300"
                  >
                    <i className="fa-solid fa-print"></i>
                    <span>Cetak Surat Jalan & Manifest</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* ======================================================== */}
      {/* MODAL 2: TAMBAH ARMADA BARU */}
      {/* ======================================================== */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
          <form
            onSubmit={handleSaveNewArmada}
            className="relative w-full max-w-lg bg-slate-900 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-sky-300 rounded-xl shadow-2xl flex flex-col max-h-[88vh] overflow-hidden my-auto"
          >
            {/* Modal Header */}
            <div className="p-3.5 px-4 bg-slate-950 [body.light-theme_&]:bg-sky-50 border-b border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center text-sm border border-emerald-500/40">
                  <i className="fa-solid fa-motorcycle"></i>
                </div>
                <div>
                  <h3 className="font-extrabold text-xs sm:text-sm text-white [body.light-theme_&]:text-slate-900">
                    Tambah Unit Armada Distribusi Baru
                  </h3>
                  <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">
                    Registrasi kendaraan pengangkut (Mobil Truk / Pickup atau Motor Roda 3 Viar)
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-4 space-y-3.5 overflow-y-auto text-xs">
              {/* Tipe Kendaraan */}
              <div>
                <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                  Tipe Kendaraan Armada *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleVehicleTypeChange('Motor Roda Tiga / Viar')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-all ${
                      newVehicleType === 'Motor Roda Tiga / Viar'
                        ? 'bg-emerald-500/20 border-emerald-400 text-white [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-900 shadow-sm'
                        : 'bg-slate-950/40 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200'
                    }`}
                  >
                    <i className="fa-solid fa-motorcycle text-emerald-400 text-lg mt-0.5"></i>
                    <div>
                      <div className="font-extrabold text-xs">Motor Roda Tiga / Viar</div>
                      <div className="text-[9.5px] text-emerald-300 [body.light-theme_&]:text-emerald-700">
                        Kapasitas 20-30 Koli • Beban 500 Kg. Lincah masuk gang & pemukiman.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleVehicleTypeChange('Suzuki Carry Pickup')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-all ${
                      newVehicleType === 'Suzuki Carry Pickup'
                        ? 'bg-amber-500/20 border-amber-400 text-white [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-900 shadow-sm'
                        : 'bg-slate-950/40 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200'
                    }`}
                  >
                    <i className="fa-solid fa-truck text-amber-400 text-lg mt-0.5"></i>
                    <div>
                      <div className="font-extrabold text-xs">Suzuki Carry / Pickup</div>
                      <div className="text-[9.5px] text-amber-300 [body.light-theme_&]:text-amber-700">
                        Kapasitas 80-100 Koli • Beban 1 Ton. Rute jalan raya & pangkalan.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleVehicleTypeChange('Daihatsu Gran Max')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-all ${
                      newVehicleType === 'Daihatsu Gran Max'
                        ? 'bg-cyan-500/20 border-cyan-400 text-white [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-900 shadow-sm'
                        : 'bg-slate-950/40 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200'
                    }`}
                  >
                    <i className="fa-solid fa-truck-ramp-box text-cyan-400 text-lg mt-0.5"></i>
                    <div>
                      <div className="font-extrabold text-xs">Daihatsu Gran Max Terpal</div>
                      <div className="text-[9.5px] text-cyan-300 [body.light-theme_&]:text-cyan-700">
                        Kapasitas 150 Koli • Beban 1,25 Ton. Multi-Koli & rute pasar induk.
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleVehicleTypeChange('Truk Mitsubishi Canter')}
                    className={`p-2.5 rounded-xl border text-left flex items-start gap-2.5 cursor-pointer transition-all ${
                      newVehicleType === 'Truk Mitsubishi Canter'
                        ? 'bg-blue-500/20 border-blue-400 text-white [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:text-blue-900 shadow-sm'
                        : 'bg-slate-950/40 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200'
                    }`}
                  >
                    <i className="fa-solid fa-truck-moving text-blue-400 text-lg mt-0.5"></i>
                    <div>
                      <div className="font-extrabold text-xs">Truk Mitsubishi Canter</div>
                      <div className="text-[9.5px] text-blue-300 [body.light-theme_&]:text-blue-700">
                        Kapasitas 320 Koli • Beban 3,5 Ton. Pasokan besar & semi-grosir.
                      </div>
                    </div>
                  </button>
                </div>
              </div>

              {/* Plat Nomor & Nama Driver */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Plat Nomor Polisi *
                  </label>
                  <input
                    type="text"
                    required
                    value={newPlateNumber}
                    onChange={(e) => setNewPlateNumber(e.target.value)}
                    placeholder="Contoh: B 6890 VTR"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-mono font-bold uppercase focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    {newVehicleType === 'Motor Roda Tiga / Viar' ? 'Nama Rider Viar *' : 'Nama Supir Penanggung Jawab *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newDriverName}
                    onChange={(e) => setNewDriverName(e.target.value)}
                    placeholder={newVehicleType === 'Motor Roda Tiga / Viar' ? 'Contoh: Samsul Arifin (Rider Viar)' : 'Contoh: Bambang Sukoco'}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-bold focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              {/* Parameter Kapasitas Koli, Beban Kg/Ton & Volume m³ */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Kapasitas Koli *
                  </label>
                  <input
                    type="number"
                    min="10"
                    max="1000"
                    value={newCapacityKoli}
                    onChange={(e) => setNewCapacityKoli(Number(e.target.value) || 25)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-cyan-400 font-mono font-bold focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Batas Beban (Kg) *
                  </label>
                  <input
                    type="number"
                    min="100"
                    max="10000"
                    step="50"
                    value={newMaxWeightKg}
                    onChange={(e) => setNewMaxWeightKg(Number(e.target.value) || 500)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-amber-400 font-mono font-bold focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Kapasitas Volume (m³) *
                  </label>
                  <input
                    type="number"
                    min="0.5"
                    max="40"
                    step="0.1"
                    value={newMaxVolumeM3}
                    onChange={(e) => setNewMaxVolumeM3(Number(e.target.value) || 1.8)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-indigo-300 font-mono font-bold focus:outline-none focus:border-indigo-400"
                  />
                </div>
              </div>

              {/* Zona Pengiriman Armada & Jam Operasional */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Zona Pengiriman Armada
                  </label>
                  <select
                    value={newDeliveryZone}
                    onChange={(e) => setNewDeliveryZone(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-semibold focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    {FLEET_DELIVERY_ZONES.map((z) => (
                      <option key={z} value={z}>{z}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Jam Operasional Armada
                  </label>
                  <input
                    type="text"
                    value={newOperatingWindow}
                    onChange={(e) => setNewOperatingWindow(e.target.value)}
                    placeholder="07:00 - 17:00 WIB"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-mono focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              {/* Kepatuhan Dokumen: STNK & KIR */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-amber-300 [body.light-theme_&]:text-amber-700 block mb-1">
                    Masa Berlaku STNK *
                  </label>
                  <input
                    type="date"
                    value={newStnkExpiry}
                    onChange={(e) => setNewStnkExpiry(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-amber-300 [body.light-theme_&]:text-amber-700 block mb-1">
                    Masa Berlaku Uji KIR *
                  </label>
                  <input
                    type="date"
                    value={newKirExpiry}
                    onChange={(e) => setNewKirExpiry(e.target.value)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-mono focus:outline-none focus:border-amber-400"
                  />
                </div>
              </div>

              {/* Rute Operasional & Status Jalan Awal */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Rute Multi-Drop Wilayah
                  </label>
                  <input
                    type="text"
                    value={newCurrentRoute}
                    onChange={(e) => setNewCurrentRoute(e.target.value)}
                    placeholder="Contoh: Rute Perumahan Blok A-C & Pasar"
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label className="text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    Status Jalan Armada Awal
                  </label>
                  <select
                    value={newStatus}
                    onChange={(e) => setNewStatus(e.target.value as any)}
                    className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-semibold focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    <option value="Siap Muat">✅ Siap Muat (Standby Depo)</option>
                    <option value="Dalam Pengantaran">🚚 Dalam Pengantaran (Sedang Jalan)</option>
                    <option value="Selesai Rute">🏁 Selesai Rute</option>
                    <option value="Servis">🔧 Servis / Perbaikan</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-3 px-4 bg-slate-950 [body.light-theme_&]:bg-sky-50 border-t border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="px-4 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white"
              >
                Batal
              </button>

              <button
                type="submit"
                className="px-5 py-2 rounded-xl text-xs font-black text-slate-950 bg-gradient-to-r from-emerald-400 to-teal-300 hover:from-emerald-300 shadow-[0_0_14px_rgba(16,185,129,0.4)] flex items-center gap-1.5 cursor-pointer border border-emerald-300"
              >
                <i className="fa-solid fa-floppy-disk text-slate-950"></i>
                <span>Simpan Armada</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: PUSAT MUAT BARANG / KOLI (1-PINTU AKSI LOGISTIK) */}
      {/* ======================================================== */}
      {editingLoadItem && (() => {
        const capacity = editingLoadItem.capacityKoli || editingLoadItem.capacityGalon || 25;
        const weightInfo = getVehicleWeightInfo(editingLoadItem);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 bg-black/80 backdrop-blur-sm animate-fadeIn">
            <div className="w-full max-w-md bg-slate-900 [body.light-theme_&]:bg-white border border-cyan-500/40 [body.light-theme_&]:border-sky-300 rounded-2xl shadow-2xl p-4.5 space-y-3.5">
              <div className="flex items-center justify-between border-b border-slate-800 [body.light-theme_&]:border-slate-200 pb-2.5">
                <h4 className="font-extrabold text-sm text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
                  <div className="w-7 h-7 rounded-lg bg-cyan-500/20 text-cyan-400 flex items-center justify-center text-xs border border-cyan-500/30">
                    <i className="fa-solid fa-boxes-packing"></i>
                  </div>
                  <span>Pusat Logistik • Muat Barang / Koli</span>
                </h4>
                <button
                  onClick={() => setEditingLoadItem(null)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white cursor-pointer font-bold text-xs"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-3 text-xs">
                {/* Info Armada */}
                <div className="p-2.5 rounded-xl bg-slate-950/60 [body.light-theme_&]:bg-slate-100 border border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
                  <div>
                    <div className="font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                      <span>{editingLoadItem.plateNumber}</span>
                      <span className="text-[10px] font-normal text-slate-400">• {editingLoadItem.driverName}</span>
                    </div>
                    <div className="text-[10px] text-slate-400">{editingLoadItem.vehicleType}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] text-slate-400">Kapasitas & Batas Beban:</div>
                    <div className="font-mono font-black text-cyan-400">{capacity} Koli • {weightInfo.tonText}</div>
                  </div>
                </div>

                {/* 1. Muatan Barang / Koli Terisi */}
                <div>
                  <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    1. Muatan Barang / Koli Terisi Aktif (0 - {capacity} Koli)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      max={capacity}
                      value={tempLoadValue}
                      onChange={(e) => {
                        const val = Math.max(0, Math.min(capacity, Number(e.target.value) || 0));
                        setTempLoadValue(val);
                        if (val > 0 && tempStatusValue === 'Siap Muat') {
                          setTempStatusValue('Dalam Pengantaran');
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-white [body.light-theme_&]:text-slate-900 font-mono font-bold text-base focus:outline-none focus:border-cyan-400"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const val = Math.min(capacity, tempLoadValue + 10);
                        setTempLoadValue(val);
                        if (val > 0) setTempStatusValue('Dalam Pengantaran');
                      }}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-[10px] font-bold cursor-pointer"
                    >
                      +10
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTempLoadValue(capacity);
                        setTempStatusValue('Dalam Pengantaran');
                      }}
                      className="px-2.5 py-2 rounded-xl bg-cyan-950 text-cyan-300 border border-cyan-500/40 text-[10px] font-bold cursor-pointer"
                    >
                      Penuh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setTempLoadValue(0);
                        setTempStatusValue('Siap Muat');
                      }}
                      className="px-2.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold cursor-pointer"
                    >
                      Nol
                    </button>
                  </div>
                  <span className="text-[9.5px] text-slate-400 mt-1 block">
                    Estimasi Beban: ~{Math.round(tempLoadValue * 19).toLocaleString('id-ID')} Kg dari batas maksimal {weightInfo.tonText}
                  </span>
                </div>

                {/* 2. Koli / Tabung Kosong Retur Ditarik */}
                <div>
                  <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    2. Koli / Tabung Kosong Retur Ditarik dari Toko (Siap Setor Depo)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min="0"
                      value={tempEmptyLoadValue}
                      onChange={(e) => setTempEmptyLoadValue(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 text-amber-400 font-mono font-bold text-base focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={() => setTempEmptyLoadValue(0)}
                      className="px-3 py-2 rounded-xl bg-amber-950/60 text-amber-300 border border-amber-500/40 text-[10px] font-bold whitespace-nowrap cursor-pointer hover:bg-amber-900/60"
                    >
                      Setor Habis (0)
                    </button>
                  </div>
                </div>

                {/* 3. Penyesuaian Status Jalan Armada */}
                <div>
                  <label className="text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 block mb-1">
                    3. Status Jalan Armada
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(['Siap Muat', 'Dalam Pengantaran', 'Selesai Rute', 'Servis'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setTempStatusValue(st)}
                        className={`p-2 rounded-lg text-left text-[11px] font-bold border transition-all cursor-pointer ${
                          tempStatusValue === st
                            ? st === 'Dalam Pengantaran'
                              ? 'bg-sky-500/20 border-cyan-400 text-cyan-300'
                              : st === 'Siap Muat'
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                              : st === 'Selesai Rute'
                              ? 'bg-indigo-500/20 border-indigo-400 text-indigo-300'
                              : 'bg-rose-500/20 border-rose-400 text-rose-300'
                            : 'bg-slate-950/40 border-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {st === 'Dalam Pengantaran' && '🚚 '}
                        {st === 'Siap Muat' && '✅ '}
                        {st === 'Selesai Rute' && '🏁 '}
                        {st === 'Servis' && '🔧 '}
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Quick Actions & Save */}
              <div className="pt-2 border-t border-slate-800 [body.light-theme_&]:border-slate-200 space-y-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setTempLoadValue(0);
                      setTempEmptyLoadValue(0);
                      handleSaveLoad('Selesai Rute');
                    }}
                    className="flex-1 px-3 py-2 rounded-xl text-[11px] font-extrabold text-indigo-300 bg-indigo-950/50 hover:bg-indigo-900/60 border border-indigo-500/40 cursor-pointer flex items-center justify-center gap-1.5 transition-all"
                    title="Selesaikan trip: Kosongkan muatan, otomatis status Selesai Rute"
                  >
                    <i className="fa-solid fa-flag-checkered"></i>
                    <span>Selesai Rute</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTempLoadValue(capacity);
                      handleSaveLoad('Dalam Pengantaran');
                    }}
                    className="flex-1 px-3 py-2 rounded-xl text-[11px] font-extrabold text-cyan-300 bg-cyan-950/50 hover:bg-cyan-900/60 border border-cyan-500/40 cursor-pointer flex items-center justify-center gap-1.5 transition-all"
                    title="Muat barang / koli penuh armada dan berangkat antar"
                  >
                    <i className="fa-solid fa-truck-fast"></i>
                    <span>Muat Penuh (Jalan)</span>
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button
                    type="button"
                    onClick={() => handleSaveLoad('Servis')}
                    className="px-2.5 py-1.5 rounded-lg text-[10px] font-bold text-rose-400 hover:text-rose-300 hover:bg-rose-950/30 cursor-pointer"
                    title="Kunci status darurat jika armada harus masuk bengkel"
                  >
                    🔧 Kunci Servis Darurat
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingLoadItem(null)}
                      className="px-3 py-1.5 rounded-lg text-xs font-bold text-slate-400 hover:text-white cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSaveLoad()}
                      className="px-4 py-1.5 rounded-xl text-xs font-black text-slate-950 bg-gradient-to-r from-cyan-400 to-teal-300 hover:from-cyan-300 cursor-pointer shadow-[0_0_12px_rgba(6,182,212,0.4)]"
                    >
                      Simpan Muatan
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
};

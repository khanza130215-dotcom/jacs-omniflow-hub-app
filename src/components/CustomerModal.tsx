import React, { useState } from 'react';
import { CustomerMasterItem, CustomerType, StoreZone } from '../types';
import { getDepoProfile, DEFAULT_DELIVERY_ZONES } from '../utils/depoProfile';

interface CustomerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveCustomer: (customer: CustomerMasterItem, andAddToMap?: boolean) => void;
  defaultCategory?: 'Mitra Grosir' | 'Toko Kelontong' | 'Pelanggan Langsung' | 'Pangkalan' | 'Rumah Tangga';
  defaultZone?: StoreZone;
}

type ModalCategoryChoice = 'Mitra Grosir' | 'Toko Kelontong' | 'Pelanggan Langsung';

const normalizeDefaultCategory = (
  cat?: CustomerModalProps['defaultCategory']
): ModalCategoryChoice => {
  if (cat === 'Mitra Grosir' || cat === 'Pangkalan') return 'Mitra Grosir';
  if (cat === 'Pelanggan Langsung' || cat === 'Rumah Tangga') return 'Pelanggan Langsung';
  return 'Toko Kelontong';
};

export const CustomerModal: React.FC<CustomerModalProps> = ({
  isOpen,
  onClose,
  onSaveCustomer,
  defaultCategory,
  defaultZone,
}) => {
  const [configuredZones, setConfiguredZones] = useState<string[]>(() =>
    getDepoProfile().deliveryZones || DEFAULT_DELIVERY_ZONES
  );
  const [categoryChoice, setCategoryChoice] = useState<ModalCategoryChoice>(() =>
    normalizeDefaultCategory(defaultCategory)
  );

  // Common Fields
  const [name, setName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [phone, setPhone] = useState('08');
  const [address, setAddress] = useState('');
  const [landmark, setLandmark] = useState('');
  const [zone, setZone] = useState<StoreZone>(
    defaultZone || (getDepoProfile().deliveryZones?.[0] ?? DEFAULT_DELIVERY_ZONES[0])
  );
  const [customZone, setCustomZone] = useState('');
  const [initialAssetDebt, setInitialAssetDebt] = useState<number>(0);
  const [creditLimit, setCreditLimit] = useState<number>(3000000);
  const [syncToMap, setSyncToMap] = useState<boolean>(true);

  // Direct/B2C Specific
  const [clusterName, setClusterName] = useState('');
  const [blockNumber, setBlockNumber] = useState('');
  const [rtRw, setRtRw] = useState('');

  // Reset or initialize on open
  React.useEffect(() => {
    if (isOpen) {
      const latestZones = getDepoProfile().deliveryZones || DEFAULT_DELIVERY_ZONES;
      setConfiguredZones(latestZones);
      if (defaultCategory) setCategoryChoice(normalizeDefaultCategory(defaultCategory));
      if (defaultZone) {
        setZone(defaultZone);
      } else if (latestZones.length > 0) {
        setZone(latestZones[0]);
      }
      setCustomZone('');
    }
  }, [isOpen, defaultCategory, defaultZone]);

  if (!isOpen) return null;

  const isDirectCustomer = categoryChoice === 'Pelanggan Langsung';
  const customerType: CustomerType = isDirectCustomer ? 'B2C' : 'B2B';
  const priceTier =
    categoryChoice === 'Mitra Grosir'
      ? 'Pangkalan'
      : categoryChoice === 'Toko Kelontong'
      ? 'Toko'
      : 'Eceran';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Nama Toko / Nama Pelanggan wajib diisi!');
      return;
    }
    if (!phone.trim() || phone.trim() === '08') {
      alert('Nomor WhatsApp / HP wajib diisi!');
      return;
    }

    const newId = customerType === 'B2B'
      ? `CUST-B2B-${Math.floor(100 + Math.random() * 900)}`
      : `CUST-B2C-${Math.floor(100 + Math.random() * 900)}`;

    const fullAddress = isDirectCustomer
      ? (address || `${clusterName || 'Area'} ${blockNumber ? 'Blok ' + blockNumber : ''} ${rtRw ? 'RT/RW ' + rtRw : ''}`).trim()
      : address.trim();

    const finalZone = zone === '__CUSTOM__' ? (customZone.trim() || configuredZones[0] || 'Zona Pusat') : zone;

    const newCustomer: CustomerMasterItem = {
      id: newId,
      type: customerType,
      name: name.trim(),
      ownerName: ownerName.trim() || undefined,
      phone: phone.trim(),
      address: fullAddress || getDepoProfile().address || 'Alamat belum dilengkapi',
      landmark: landmark.trim() || undefined,
      zone: finalZone,
      priceTier,
      emptyGallonDebt: Number(initialAssetDebt) || 0,
      currentReceivable: 0,
      creditLimit: isDirectCustomer ? 0 : Number(creditLimit) || 0,
      b2bCategory: categoryChoice === 'Mitra Grosir' ? 'Agen / Pangkalan' : categoryChoice === 'Toko Kelontong' ? 'Toko Kelontong' : undefined,
      ...(isDirectCustomer ? {
        clusterName: clusterName.trim() || undefined,
        blockNumber: blockNumber.trim() || undefined,
        rtRw: rtRw.trim() || undefined,
      } : {}),
      lastTransactionDate: new Date().toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' }),
      lastTransactionAmount: 0,
    };

    onSaveCustomer(newCustomer, syncToMap);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
      <div className="relative bg-slate-900 [body.light-theme_&]:bg-white border-2 border-sky-400/50 [body.light-theme_&]:border-sky-300 rounded-xl shadow-2xl w-full max-w-xl max-h-[88vh] flex flex-col overflow-hidden my-auto text-slate-100 [body.light-theme_&]:text-slate-900 border-t-[4px] border-t-sky-500">
        {/* Header */}
        <div className="p-3.5 px-4 bg-slate-950/80 [body.light-theme_&]:bg-sky-50/80 border-b border-slate-800 [body.light-theme_&]:border-sky-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-sky-500/20 text-sky-400 [body.light-theme_&]:bg-sky-100 [body.light-theme_&]:text-sky-700 flex items-center justify-center text-sm font-bold border border-sky-400/40 shadow-[0_0_10px_rgba(14,165,233,0.35)]">
              <i className="fa-solid fa-user-plus"></i>
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-white [body.light-theme_&]:text-slate-900 leading-tight">
                Pendaftaran Master Pelanggan Baru
              </h3>
              <p className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">
                Tersimpan langsung ke database Master Pelanggan, Kasir POS, & Peta Sebaran Toko
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="w-7 h-7 rounded-lg bg-slate-800 [body.light-theme_&]:bg-slate-100 text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 flex items-center justify-center text-xs transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {/* Segment Selector: Mitra Grosir vs Toko Kelontong vs Pelanggan Langsung */}
          <div>
            <label className="block text-[10px] font-bold text-slate-300 [body.light-theme_&]:text-slate-600 uppercase tracking-wider mb-1.5">
              Kategori Pelanggan &amp; Tier Harga *
            </label>
            <div className="grid grid-cols-3 gap-1.5">
              {(['Mitra Grosir', 'Toko Kelontong', 'Pelanggan Langsung'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategoryChoice(cat)}
                  className={`py-2 px-2 rounded-xl border flex flex-col items-center justify-center gap-1 font-bold cursor-pointer transition-all text-center ${
                    categoryChoice === cat
                      ? cat === 'Mitra Grosir'
                        ? 'bg-amber-500/25 border-amber-400 text-amber-200 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-900 shadow-[0_0_12px_rgba(245,158,11,0.35)]'
                        : cat === 'Toko Kelontong'
                        ? 'bg-sky-500/25 border-sky-400 text-sky-200 [body.light-theme_&]:bg-sky-100 [body.light-theme_&]:text-sky-900 shadow-[0_0_12px_rgba(14,165,233,0.35)]'
                        : 'bg-emerald-500/25 border-emerald-400 text-emerald-200 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:text-emerald-900 shadow-[0_0_12px_rgba(16,185,129,0.35)]'
                      : 'bg-slate-800/70 [body.light-theme_&]:bg-slate-100 border-slate-700 [body.light-theme_&]:border-slate-300 text-slate-400 [body.light-theme_&]:text-slate-600 hover:border-slate-500'
                  }`}
                >
                  <i
                    className={`text-xs ${
                      cat === 'Mitra Grosir'
                        ? 'fa-solid fa-warehouse'
                        : cat === 'Toko Kelontong'
                        ? 'fa-solid fa-store'
                        : 'fa-solid fa-user-tag'
                    }`}
                  ></i>
                  <span className="text-[11px] font-extrabold">{cat}</span>
                  <span className="text-[8.5px] font-normal opacity-80 leading-tight">
                    {cat === 'Mitra Grosir'
                      ? 'Tier 1 (Grosir Master SKU)'
                      : cat === 'Toko Kelontong'
                      ? 'Tier 2 (Semi-Grosir)'
                      : 'Tier 3 (Harga Retail)'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Form Fields: General */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                {isDirectCustomer ? 'Nama Pelanggan / Pembeli *' : 'Nama Toko / Mitra B2B *'}
              </label>
              <input
                type="text"
                required
                placeholder={isDirectCustomer ? 'Cth: Bpk. Gunawan Wibisono' : 'Cth: Toko Berkah Mandiri'}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-sky-400 font-medium"
              />
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                {isDirectCustomer ? 'Nama Penerima / PIC' : 'Nama Pemilik / PIC Toko'}
              </label>
              <input
                type="text"
                placeholder={isDirectCustomer ? 'Cth: Ibu Dewi Ratna' : 'Cth: H. Ahmad Fauzi'}
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-sky-400 font-medium"
              />
            </div>
          </div>

          {/* Row 2: WhatsApp & Zona/Rayon */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                No. WhatsApp / HP (Wajib Notif) *
              </label>
              <div className="relative">
                <input
                  type="text"
                  required
                  placeholder="0812-xxxx-xxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-2.5 py-1.5 font-mono rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-sky-400 pl-8"
                />
                <i className="fa-brands fa-whatsapp text-emerald-400 absolute left-2.5 top-2.5 text-xs"></i>
              </div>
            </div>

            <div>
              <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                Zona / Rayon Distribusi *
              </label>
              <select
                value={configuredZones.includes(zone) || zone === '__CUSTOM__' ? zone : '__CUSTOM__'}
                onChange={(e) => setZone(e.target.value as StoreZone)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-sky-400 cursor-pointer font-semibold text-xs"
              >
                {configuredZones.map((z) => (
                  <option key={z} value={z}>
                    {z}
                  </option>
                ))}
                <option value="__CUSTOM__">Zona Lainnya (Input Manual)...</option>
              </select>
              {(zone === '__CUSTOM__' || !configuredZones.includes(zone)) && (
                <input
                  type="text"
                  placeholder="Ketik nama zona / rute distribusi..."
                  value={zone === '__CUSTOM__' ? customZone : zone}
                  onChange={(e) => {
                    if (zone === '__CUSTOM__') {
                      setCustomZone(e.target.value);
                    } else {
                      setZone(e.target.value);
                    }
                  }}
                  className="w-full mt-1.5 px-2.5 py-1 rounded-lg bg-slate-950 [body.light-theme_&]:bg-slate-50 border border-sky-500/40 text-xs text-white [body.light-theme_&]:text-slate-900 focus:outline-none"
                />
              )}
            </div>
          </div>

          {/* Row 3: Alamat Lengkap & Patokan */}
          <div>
            <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
              Alamat Lengkap *
            </label>
            <input
              type="text"
              required
              placeholder="Cth: Jl. Perintis Kemerdekaan No. 88, Blok Ruko B"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-sky-400 text-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[10.5px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1">
                Titik Patokan / Landmark
              </label>
              <input
                type="text"
                placeholder="Cth: Sebelah Pasar Induk / Samping Minimarket"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 [body.light-theme_&]:border-sky-300 text-white [body.light-theme_&]:text-slate-900 focus:outline-none focus:border-sky-400 text-xs"
              />
            </div>

            {/* Saldo Awal Aset Kemasan Dipinjam */}
            <div>
              <label className="block text-[10.5px] font-bold text-amber-300 [body.light-theme_&]:text-amber-800 mb-1">
                Saldo Awal Aset Kemasan Dipinjam (Opsional)
              </label>
              <div className="relative">
                <input
                  type="number"
                  min="0"
                  value={initialAssetDebt}
                  onChange={(e) => setInitialAssetDebt(Number(e.target.value) || 0)}
                  className="w-full px-2.5 py-1.5 pr-12 font-mono font-bold rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-amber-500/50 [body.light-theme_&]:border-amber-400 text-amber-300 [body.light-theme_&]:text-amber-800 focus:outline-none text-xs"
                />
                <span className="absolute right-2.5 top-2 text-[10px] text-slate-400 font-semibold">
                  Unit
                </span>
              </div>
              <p className="text-[9px] text-slate-400 mt-0.5">
                Palet, krat, atau kemasan returnable yang dipinjam sebelum registrasi
              </p>
            </div>
          </div>

          {/* Direct Customer Specific Fields: Cluster, Blok, RT/RW */}
          {isDirectCustomer && (
            <div className="p-2.5 rounded-xl bg-slate-950/50 [body.light-theme_&]:bg-emerald-50/50 border border-emerald-500/30 grid grid-cols-3 gap-2 text-xs">
              <div>
                <label className="block text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600 mb-0.5">
                  Cluster / Perumahan
                </label>
                <input
                  type="text"
                  placeholder="Cth: Cluster Pasadena"
                  value={clusterName}
                  onChange={(e) => setClusterName(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 text-xs text-white [body.light-theme_&]:text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600 mb-0.5">
                  Blok / No. Rumah
                </label>
                <input
                  type="text"
                  placeholder="Cth: Blok C3 No. 15"
                  value={blockNumber}
                  onChange={(e) => setBlockNumber(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 text-xs text-white [body.light-theme_&]:text-slate-900"
                />
              </div>
              <div>
                <label className="block text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600 mb-0.5">
                  RT / RW
                </label>
                <input
                  type="text"
                  placeholder="Cth: RT 02 / RW 09"
                  value={rtRw}
                  onChange={(e) => setRtRw(e.target.value)}
                  className="w-full px-2 py-1 rounded bg-slate-800 [body.light-theme_&]:bg-white border border-slate-700 text-xs text-white [body.light-theme_&]:text-slate-900"
                />
              </div>
            </div>
          )}

          {/* B2B Specific: Plafon Kredit Tempo */}
          {!isDirectCustomer && (
            <div className="p-2.5 rounded-xl bg-slate-950/50 [body.light-theme_&]:bg-amber-50/50 border border-amber-500/30 flex items-center justify-between gap-3 text-xs">
              <div>
                <span className="font-bold text-amber-300 [body.light-theme_&]:text-amber-800 text-[11px] block">
                  Plafon Kredit Bon / Tempo (Limit Piutang)
                </span>
                <span className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Batas maksimal nota hutang sebelum otomatis terkunci di kasir
                </span>
              </div>
              <div className="w-40 relative">
                <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[11px] font-mono font-bold text-amber-400 [body.light-theme_&]:text-amber-700 pointer-events-none">
                  Rp
                </span>
                <input
                  type="text"
                  inputMode="numeric"
                  value={creditLimit > 0 ? creditLimit.toLocaleString('id-ID') : ''}
                  placeholder="0"
                  onChange={(e) => {
                    const numeric = Number(e.target.value.replace(/\D/g, '')) || 0;
                    setCreditLimit(numeric);
                  }}
                  className="w-full pl-8 pr-2.5 py-1.5 font-mono font-bold text-right rounded-lg bg-slate-800 [body.light-theme_&]:bg-white border border-amber-500/40 text-amber-300 [body.light-theme_&]:text-amber-900 text-xs focus:outline-none focus:border-amber-400"
                />
              </div>
            </div>
          )}

          {/* Sync Checkbox to Maps CRM */}
          <div className="p-2 px-3 rounded-lg bg-cyan-950/20 [body.light-theme_&]:bg-cyan-50 border border-cyan-500/30 flex items-center justify-between cursor-pointer" onClick={() => setSyncToMap(!syncToMap)}>
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={syncToMap}
                onChange={(e) => setSyncToMap(e.target.checked)}
                className="w-4 h-4 rounded text-cyan-500 focus:ring-0 cursor-pointer"
              />
              <div>
                <span className="text-[11px] font-bold text-cyan-300 [body.light-theme_&]:text-cyan-900 block leading-tight">
                  Sinkronkan ke Peta & Radar Toko (Maps CRM)
                </span>
                <span className="text-[9.5px] text-slate-400 [body.light-theme_&]:text-slate-600">
                  Otomatis muncul di peta rute supir & kanvasing lapangan
                </span>
              </div>
            </div>
            <i className="fa-solid fa-map-location-dot text-cyan-400 text-sm"></i>
          </div>

          </div>

          {/* Modal Actions */}
          <div className="shrink-0 px-4 py-3 bg-slate-950/80 [body.light-theme_&]:bg-slate-50 flex items-center justify-end gap-2 border-t border-slate-800 [body.light-theme_&]:border-sky-200">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 [body.light-theme_&]:bg-slate-200 [body.light-theme_&]:text-slate-700 text-xs font-bold cursor-pointer transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-cyan-500 hover:from-sky-400 hover:to-cyan-400 text-slate-950 text-xs font-black shadow-[0_0_12px_rgba(14,165,233,0.35)] cursor-pointer flex items-center gap-1.5 transition-all"
            >
              <i className="fa-solid fa-user-check"></i>
              Simpan Master Pelanggan
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

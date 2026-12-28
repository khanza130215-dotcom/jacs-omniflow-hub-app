import React, { useState, useEffect, useRef } from 'react';
import { ProductMasterItem, ParentCategoryType, MultiUomType, ProductUomLevel } from '../types';

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaveProduct: (product: ProductMasterItem) => void;
  existingCount?: number;
  existingProducts?: ProductMasterItem[];
  initialProduct?: ProductMasterItem | null;
}

export const PARENT_CATEGORY_CONFIG: {
  id: ParentCategoryType;
  label: string;
  icon: string;
  color: string;
  subCategories: string[];
  defaultUnit: string;
  isConsumable: boolean;
}[] = [
  {
    id: 'FMCG_FOOD',
    label: 'Makanan & Sembako',
    icon: 'fa-solid fa-bowl-rice',
    color: 'from-amber-600 to-orange-600 text-amber-300',
    subCategories: ['Beras & Karungan', 'Minyak Goreng', 'Mi Instan & Pasta', 'Gula & Bumbu', 'Kopi, Teh & Susu', 'Makanan Ringan / Snack'],
    defaultUnit: 'Karton',
    isConsumable: true,
  },
  {
    id: 'AIR_MINUM',
    label: 'Minuman / RTD',
    icon: 'fa-solid fa-droplet',
    color: 'from-cyan-600 to-blue-600 text-cyan-300',
    subCategories: ['Air Mineral Galon 19L', 'Kemasan Botol / Dus', 'Kemasan Gelas / Cup', 'Minuman Ringan / Soda', 'Teh & Kopi RTD'],
    defaultUnit: 'Karton',
    isConsumable: true,
  },
  {
    id: 'FMCG_NON_FOOD',
    label: 'Personal Care / Sabun',
    icon: 'fa-solid fa-pump-soap',
    color: 'from-emerald-600 to-teal-600 text-emerald-300',
    subCategories: ['Sabun Mandi & Perawatan Tubuh', 'Sampo & Perawatan Rambut', 'Pasta Gigi & Mulut', 'Deterjen & Sabun Cuci Piring', 'Pembersih Lantai & Karbol', 'Tisu & Perlengkapan Sanitasi'],
    defaultUnit: 'Karton',
    isConsumable: true,
  },
  {
    id: 'NON_FMCG_LOGISTIK',
    label: 'Kemasan & Logistik',
    icon: 'fa-solid fa-boxes-stacked',
    color: 'from-purple-600 to-indigo-600 text-purple-300',
    subCategories: ['Palet Plastik / Kayu', 'Krat Botol & Peti Logistik', 'Tabung Gas LPG & Selang', 'Peralatan & Aksesoris Gudang'],
    defaultUnit: 'Unit',
    isConsumable: false,
  },
];

export const UNIVERSAL_PURCHASE_UNITS = [
  'Pcs',
  'Lusin',
  'Pack',
  'Dus',
  'Karton',
  'Bal',
  'Sak',
  'Botol',
  'Sachet',
  'Gram',
  'Ml',
  'Kg',
  'Liter',
] as const;

export const ProductModal: React.FC<ProductModalProps> = ({
  isOpen,
  onClose,
  onSaveProduct,
  existingCount = 8,
  existingProducts = [],
  initialProduct = null,
}) => {
  const barcodeInputRef = useRef<HTMLInputElement>(null);
  const skuInputRef = useRef<HTMLInputElement>(null);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [skuCode, setSkuCode] = useState('');
  const [barcode, setBarcode] = useState('');
  const [name, setName] = useState('');
  
  // 1. Parent Category & Sub-Category
  const [parentCategory, setParentCategory] = useState<ParentCategoryType>('FMCG_FOOD');
  const [subCategory, setSubCategory] = useState('Beras & Karungan');
  const [customSubCategory, setCustomSubCategory] = useState('');

  // 2. Base Unit & Packaging
  const [baseUnit, setBaseUnit] = useState<string>('Pcs');
  const [customBaseUnit, setCustomBaseUnit] = useState('');
  const [packagingSizeNum, setPackagingSizeNum] = useState<string>('');
  const [packagingSizeUnit, setPackagingSizeUnit] = useState<string>('Pcs');

  // 3. Multi-UoM
  const [hasMultiUom, setHasMultiUom] = useState(false);
  const [higherUom, setHigherUom] = useState<MultiUomType>('Karton');
  const [conversionRatio, setConversionRatio] = useState<number>(24);

  // 4. Stock & Entry (Baru / Lama)
  const [entryDate, setEntryDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [stock, setStock] = useState<number | string>('');
  const [warningThresholdValue, setWarningThresholdValue] = useState<number | string>('');
  const [batchNumber, setBatchNumber] = useState('');
  const [expiredDate, setExpiredDate] = useState('');

  // Brand & Supplier
  const [brand, setBrand] = useState('');
  const [supplier, setSupplier] = useState('');

  // Pricing Scheme: 'tier' | 'flat'
  const [pricingScheme, setPricingScheme] = useState<'tier' | 'flat'>('tier');
  const [hpp, setHpp] = useState<number | string>('');
  const [flatPrice, setFlatPrice] = useState<number | string>('');
  const [pricePangkalan, setPricePangkalan] = useState<number | string>('');
  const [priceToko, setPriceToko] = useState<number | string>('');
  const [priceRetail, setPriceRetail] = useState<number | string>('');

  const generateSkuForCategory = (cat: ParentCategoryType) => {
    const prefix = cat === 'AIR_MINUM' ? 'MNM' : cat === 'FMCG_FOOD' ? 'MKN' : cat === 'FMCG_NON_FOOD' ? 'PRS' : 'KMS';
    const randNum = Math.floor(100 + Math.random() * 900);
    const candidate = `${prefix}-${randNum}`;
    return candidate;
  };

  useEffect(() => {
    if (isOpen) {
      if (initialProduct) {
        setSkuCode(initialProduct.sku_code || initialProduct.sku || initialProduct.id);
        setBarcode(initialProduct.barcode || '');
        setName(initialProduct.name);
        setParentCategory(initialProduct.parentCategory || 'FMCG_FOOD');
        setSubCategory(initialProduct.category || 'Makanan & Sembako');
        setCustomSubCategory('');
        setPackagingSizeNum(initialProduct.packagingSize || '');
        setBaseUnit(initialProduct.unit || 'Pcs');
        setCustomBaseUnit('');
        setBrand(initialProduct.brand || '');
        setSupplier(initialProduct.supplier || '');
        setPricingScheme(initialProduct.pricingScheme || 'tier');
        setHpp(initialProduct.hpp ?? '');
        setFlatPrice(initialProduct.flatPrice ?? '');
        setPricePangkalan(initialProduct.pricePangkalan ?? '');
        setPriceToko(initialProduct.priceToko ?? '');
        setPriceRetail(initialProduct.priceRetail ?? '');
        setStock(initialProduct.stock ?? '');
        setWarningThresholdValue(initialProduct.warningThresholdValue ?? initialProduct.minStock ?? '');
        setBatchNumber(initialProduct.batchNumber || '');
        setExpiredDate(initialProduct.expiredDate || '');
        setEntryDate(new Date().toISOString().slice(0, 10));

        if (initialProduct.uomLevels && initialProduct.uomLevels.length > 0) {
          setHasMultiUom(true);
          const higher = initialProduct.uomLevels[0];
          setHigherUom(higher.unit);
          setConversionRatio(higher.conversionRatio);
        } else {
          setHasMultiUom(false);
          setHigherUom('Karton');
          setConversionRatio(24);
        }
      } else {
        const initialCat: ParentCategoryType = 'FMCG_FOOD';
        setParentCategory(initialCat);
        setSkuCode(generateSkuForCategory(initialCat));
        setBarcode('');
        setName('');
        setSubCategory('Beras & Karungan');
        setCustomSubCategory('');
        setPackagingSizeNum('');
        setBaseUnit('Pcs');
        setCustomBaseUnit('');
        setBrand('');
        setSupplier('');
        setPricingScheme('tier');
        setHpp('');
        setFlatPrice('');
        setPricePangkalan('');
        setPriceToko('');
        setPriceRetail('');
        setStock('');
        setWarningThresholdValue('');
        setHasMultiUom(false);
        setHigherUom('Karton');
        setConversionRatio(24);
        setBatchNumber('');
        setExpiredDate('');
        setEntryDate(new Date().toISOString().slice(0, 10));
      }
    }
  }, [isOpen, initialProduct]);

  const handleParentCategoryChange = (cat: ParentCategoryType) => {
    setParentCategory(cat);
    const conf = PARENT_CATEGORY_CONFIG.find((c) => c.id === cat);
    if (conf) {
      setSubCategory(conf.subCategories[0] || 'Umum');
      setBaseUnit(conf.defaultUnit);
    }
    if (!initialProduct) {
      setSkuCode(generateSkuForCategory(cat));
    }
  };

  if (!isOpen) return null;

  const resolvedCategory = subCategory === 'Lainnya'
    ? (customSubCategory.trim() || 'Lain-lain')
    : subCategory;

  const resolvedUnit = customBaseUnit.trim() ? customBaseUnit.trim() : baseUnit;
  const currentCategoryConf = PARENT_CATEGORY_CONFIG.find((c) => c.id === parentCategory);
  const isConsumable = currentCategoryConf ? currentCategoryConf.isConsumable : false;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      alert('Nama produk / barang wajib diisi!');
      return;
    }
    if (!skuCode.trim()) {
      alert('Kode SKU wajib diisi!');
      return;
    }

    const cleanSku = skuCode.trim().toUpperCase();
    if (!initialProduct && existingProducts.some(p => (p.sku_code || p.sku || p.id) === cleanSku)) {
      alert(`Kode SKU "${cleanSku}" sudah terdaftar di sistem! Harap gunakan kode unik lain.`);
      skuInputRef.current?.focus();
      return;
    }

    const numStock = Number(stock) || 0;
    const numHpp = Number(hpp) || 0;
    const numFlat = Number(flatPrice) || 0;
    const numPang = Number(pricePangkalan) || 0;
    const numToko = Number(priceToko) || 0;
    const numRetail = Number(priceRetail) || 0;
    const numThreshold = Number(warningThresholdValue) || 10;

    const uomLevels: ProductUomLevel[] = hasMultiUom
      ? [
          {
            unit: higherUom,
            conversionRatio: Number(conversionRatio) || 24,
            priceRetail: numRetail * (Number(conversionRatio) || 24),
            priceToko: numToko * (Number(conversionRatio) || 24),
            pricePangkalan: numPang * (Number(conversionRatio) || 24),
            isDefault: false,
          },
        ]
      : [];

    const newProduct: ProductMasterItem = {
      id: cleanSku,
      sku: cleanSku,
      sku_code: cleanSku,
      barcode: barcode.trim() ? barcode.trim() : cleanSku,
      name: name.trim(),
      category: resolvedCategory,
      parentCategory,
      brand: brand.trim() || '-',
      unit: resolvedUnit,
      packaging: hasMultiUom ? higherUom : resolvedUnit,
      packaging_multiplier: hasMultiUom ? (Number(conversionRatio) || 1) : 1,
      price_distributor: numPang || numFlat || 0,
      stock_warehouse: numStock,
      min_stock_alert: numThreshold,
      packagingSize: packagingSizeNum.trim() ? `${packagingSizeNum} ${packagingSizeUnit}` : undefined,
      stock: numStock,
      minStock: numThreshold,
      reorderPoint: numThreshold * 1.5,
      hpp: numHpp,
      pricingScheme,
      flatPrice: pricingScheme === 'flat' ? numFlat : undefined,
      pricePangkalan: numPang,
      priceToko: numToko,
      priceRetail: numRetail,
      supplier: supplier.trim() || '-',
      warningMode: 'quantity',
      maxCapacity: Math.max(numStock * 2, 500),
      warningThresholdValue: numThreshold,
      uomLevels: uomLevels.length > 0 ? uomLevels : undefined,
      selectedUom: baseUnit as any,
      batchNumber: batchNumber.trim() || undefined,
      expiredDate: expiredDate.trim() || undefined,
      isConsumable,
      moq: 1,
    };

    onSaveProduct(newProduct);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto animate-fadeIn">
      <div className="relative bg-slate-900 border-2 border-purple-500/60 rounded-xl shadow-2xl w-[96vw] max-w-5xl max-h-[88vh] flex flex-col overflow-hidden my-auto text-slate-100 border-t-[4px] border-t-purple-500">
        
        {/* Modal Header */}
        <div className="p-4 px-5 bg-slate-950/90 border-b border-slate-800 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-purple-500/20 text-purple-400 flex items-center justify-center text-sm font-bold border border-purple-400/40 shadow-[0_0_12px_rgba(168,85,247,0.35)]">
              <i className="fa-solid fa-boxes-packing"></i>
            </div>
            <div>
              <h3 className="font-extrabold text-sm sm:text-base text-white leading-tight">
                {initialProduct ? `Edit Master SKU [${initialProduct.id}]` : 'Tambah Master Produk & SKU Multi-Distributor'}
              </h3>
              <p className="text-[11px] text-slate-400">
                Formulir Input Master Data Barang • 100% Bersih dari format order
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            type="button"
            className="w-8 h-8 rounded-xl bg-slate-800 text-slate-400 hover:text-white flex items-center justify-center text-sm transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="flex-1 min-h-0 flex flex-col overflow-hidden text-xs sm:text-sm">
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          
          {/* BARIS 1 — Identitas Produk (Barcode & SKU) */}
          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-purple-500/35 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-black uppercase text-purple-300 tracking-wider flex items-center gap-1.5">
                <i className="fa-solid fa-barcode"></i>
                <span>Baris 1 — Identitas Produk &amp; Scanner</span>
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Barcode / EAN-13
                </label>
                <input
                  ref={barcodeInputRef}
                  type="text"
                  placeholder="Scan alat scanner atau ketik manual (8–14 digit)"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      skuInputRef.current?.focus();
                    }
                  }}
                  className="w-full px-3 py-2 font-mono font-bold rounded-xl bg-slate-900 border border-slate-700 text-cyan-300 focus:outline-none focus:border-cyan-400 text-xs"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Kode SKU / ID Produk *
                </label>
                <div className="relative">
                  <input
                    ref={skuInputRef}
                    type="text"
                    required
                    placeholder="Contoh: MKN-001, MNM-001..."
                    value={skuCode}
                    onChange={(e) => setSkuCode(e.target.value.toUpperCase())}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        nameInputRef.current?.focus();
                      }
                    }}
                    className="w-full px-3.5 py-2 font-mono font-bold rounded-xl bg-slate-900 border border-purple-500/50 text-purple-300 focus:outline-none focus:border-purple-400 text-xs pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const newSku = generateSkuForCategory(parentCategory);
                      setSkuCode(newSku);
                    }}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg bg-slate-800 text-slate-300 hover:text-white cursor-pointer"
                    title="Generate Ulang SKU Berbasis Kategori"
                  >
                    <i className="fa-solid fa-arrows-rotate text-xs"></i>
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* BARIS 2 — Detail Produk (Nama, Brand, Supplier) */}
          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
            <span className="text-[11px] font-black uppercase text-slate-300 tracking-wider block">
              Baris 2 — Detail Nama &amp; Pemasok
            </span>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Nama Produk *
              </label>
              <input
                ref={nameInputRef}
                type="text"
                required
                placeholder="Cth: Beras Premium Ramos 5kg, Minyak Goreng Bimoli 2L..."
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3.5 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-bold text-sm focus:outline-none focus:border-purple-400 placeholder:text-slate-500"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Merk / Brand
                </label>
                <input
                  type="text"
                  placeholder="Cth: Sania, Bimoli, Indofood, Unilever..."
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-purple-400 placeholder:text-slate-500"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Supplier / Pemasok
                </label>
                <input
                  type="text"
                  placeholder="Cth: PT Indofood Sukses Makmur, Distributor Lokal..."
                  value={supplier}
                  onChange={(e) => setSupplier(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white text-xs focus:outline-none focus:border-purple-400 placeholder:text-slate-500"
                />
              </div>
            </div>
          </div>

          {/* BARIS 3 — Kategori & Kemasan */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            
            {/* Kiri: Kategori & Sub-Kategori */}
            <div className="p-3.5 rounded-xl bg-slate-950/75 border border-purple-500/30 space-y-3">
              <span className="text-[11px] font-black uppercase text-purple-300 tracking-wider block">
                Baris 3A — Kategori &amp; Sub-Kategori *
              </span>

              <div className="grid grid-cols-2 gap-2.5">
                {PARENT_CATEGORY_CONFIG.map((cat) => {
                  const isActive = parentCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => handleParentCategoryChange(cat.id)}
                      className={`p-3 rounded-xl text-left border transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                        isActive
                          ? 'bg-purple-600/30 border-purple-400 text-white shadow-[0_0_12px_rgba(168,85,247,0.3)] ring-1 ring-purple-400'
                          : 'bg-slate-900 border-slate-800 text-slate-400 hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center justify-between w-full">
                        <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${isActive ? 'bg-purple-500/30 text-purple-200' : 'bg-slate-800 text-slate-400'}`}>
                          <i className={`${cat.icon} text-xs`}></i>
                        </span>
                        {isActive && <span className="w-2 h-2 rounded-full bg-purple-400"></span>}
                      </div>
                      <span className="font-extrabold text-[11px] leading-snug">
                        {cat.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Sub-Kategori Barang *
                </label>
                <select
                  value={subCategory}
                  onChange={(e) => setSubCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-semibold focus:outline-none focus:border-purple-400 text-xs cursor-pointer"
                >
                  {(currentCategoryConf?.subCategories || []).map((sub) => (
                    <option key={sub} value={sub}>
                      {sub}
                    </option>
                  ))}
                  <option value="Lainnya">Kategori Lainnya (Input Manual)</option>
                </select>
                {subCategory === 'Lainnya' && (
                  <input
                    type="text"
                    required
                    placeholder="Ketik nama sub-kategori baru..."
                    value={customSubCategory}
                    onChange={(e) => setCustomSubCategory(e.target.value)}
                    className="w-full mt-2 px-3 py-1.5 text-xs rounded-xl bg-slate-950 border border-purple-400 text-purple-300 focus:outline-none"
                  />
                )}
              </div>
            </div>

            {/* Kanan: Satuan Dasar, Ukuran Kemasan & Multi-UoM */}
            <div className="p-3.5 rounded-xl bg-slate-950/75 border border-indigo-500/30 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-black uppercase text-indigo-300 tracking-wider">
                  Baris 3B — Satuan &amp; Kemasan
                </span>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={hasMultiUom}
                    onChange={(e) => setHasMultiUom(e.target.checked)}
                    className="w-4 h-4 rounded text-purple-600 cursor-pointer"
                  />
                  <span className="text-[10.5px] font-bold text-indigo-300">
                    Aktifkan Multi-UoM
                  </span>
                </label>
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Satuan Dasar *
                </label>
                <select
                  value={baseUnit}
                  onChange={(e) => {
                    setBaseUnit(e.target.value);
                    setCustomBaseUnit('');
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-indigo-500/50 text-indigo-300 font-bold focus:outline-none text-xs cursor-pointer"
                >
                  {UNIVERSAL_PURCHASE_UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u}
                    </option>
                  ))}
                  <option value="Lainnya">Lainnya (Ketik Manual)</option>
                </select>
                {baseUnit === 'Lainnya' && (
                  <input
                    type="text"
                    required
                    placeholder="Ketik nama satuan baru..."
                    value={customBaseUnit}
                    onChange={(e) => setCustomBaseUnit(e.target.value)}
                    className="w-full mt-2 px-3 py-1.5 text-xs rounded-xl bg-slate-950 border border-indigo-400 text-indigo-300 focus:outline-none"
                  />
                )}
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Ukuran / Isi Kemasan (Opsional)
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <div className="sm:col-span-5">
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder="Cth: 24, 5, 650"
                      value={packagingSizeNum}
                      onChange={(e) => setPackagingSizeNum(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-white font-mono font-bold focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-7">
                    <select
                      value={packagingSizeUnit}
                      onChange={(e) => setPackagingSizeUnit(e.target.value)}
                      className="w-full px-3 py-2 text-xs rounded-xl bg-slate-900 border border-slate-700 text-purple-300 font-bold focus:outline-none cursor-pointer"
                    >
                      {UNIVERSAL_PURCHASE_UNITS.map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {hasMultiUom && (
                <div className="p-3 rounded-xl bg-slate-900 border border-indigo-400/40 space-y-2">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-bold text-indigo-300 mb-1">
                        Satuan Grosir (Lebih Besar)
                      </label>
                      <select
                        value={higherUom}
                        onChange={(e) => setHigherUom(e.target.value as MultiUomType)}
                        className="w-full px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-white font-bold text-xs"
                      >
                        <option value="Karton">Karton</option>
                        <option value="Dus">Dus</option>
                        <option value="Bal">Bal</option>
                        <option value="Slop">Slop</option>
                        <option value="Lusin">Lusin</option>
                        <option value="Box">Box</option>
                        <option value="Pack">Pack</option>
                        <option value="Sak">Sak</option>
                        <option value="Renceng">Renceng</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-indigo-300 mb-1">
                        Rasio Konversi (1 {higherUom} = ...)
                      </label>
                      <div className="flex items-center gap-1.5">
                        <input
                          type="number"
                          min="2"
                          value={conversionRatio}
                          onChange={(e) => setConversionRatio(Math.max(2, Number(e.target.value)))}
                          className="w-20 px-2.5 py-1.5 rounded-lg bg-slate-800 border border-slate-700 text-cyan-300 font-mono font-black text-center text-xs"
                        />
                        <span className="text-[10px] text-slate-300 font-bold">{baseUnit}</span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

          </div>

          {/* BARIS 4 — Pencatatan Stok Masuk (Data Baru / Lama) */}
          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-emerald-500/35 space-y-3">
            <span className="text-[11px] font-black uppercase text-emerald-300 tracking-wider block">
              Baris 4 — Pencatatan Stok Masuk &amp; Batch
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Tanggal Masuk * <span className="text-[9.5px] font-mono text-slate-400">(dd/mm/yyyy)</span>
                </label>
                <input
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-emerald-300 font-mono font-bold text-xs"
                />
                {entryDate && (
                  <div className="text-[9.5px] font-mono text-emerald-400/90 mt-1">
                    {entryDate.split('-').reverse().join('/')}
                  </div>
                )}
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Jumlah Stok Masuk *
                </label>
                <input
                  type="number"
                  min="0"
                  required
                  placeholder="0"
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono font-bold text-xs"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Batas Kritis (Alert)
                </label>
                <input
                  type="number"
                  min="1"
                  placeholder="Contoh: 10"
                  value={warningThresholdValue}
                  onChange={(e) => setWarningThresholdValue(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-rose-500/50 text-rose-300 font-mono font-bold text-xs"
                />
              </div>

              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  No. Batch Produksi (Opsional)
                </label>
                <input
                  type="text"
                  placeholder="Cth: BATCH-2026-X"
                  value={batchNumber}
                  onChange={(e) => setBatchNumber(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-white font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div>
                <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                  Tanggal Expired (Opsional) <span className="text-[9.5px] font-mono text-slate-400">(dd/mm/yyyy)</span>
                </label>
                <input
                  type="date"
                  value={expiredDate}
                  onChange={(e) => setExpiredDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 font-mono text-xs font-bold"
                />
                {expiredDate ? (
                  <div className="text-[9.5px] font-mono text-amber-300/90 mt-1">
                    {expiredDate.split('-').reverse().join('/')}
                  </div>
                ) : (
                  <div className="text-[9.5px] font-mono text-slate-500 mt-1">
                    Format: dd/mm/yyyy
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* BARIS 5 — Skema Harga (Multi-Tier / Flat) */}
          <div className="p-3.5 rounded-xl bg-slate-950/75 border border-slate-800 space-y-3">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <span className="text-[11px] font-black uppercase text-slate-300 tracking-wider">
                Baris 5 — Skema Harga Penjualan (Per {baseUnit})
              </span>
              <div className="flex items-center gap-1 bg-slate-900 p-0.5 rounded-xl text-[10px] font-bold border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPricingScheme('tier')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    pricingScheme === 'tier'
                      ? 'bg-purple-600 text-white font-extrabold shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Multi-Tier (3 Level)
                </button>
                <button
                  type="button"
                  onClick={() => setPricingScheme('flat')}
                  className={`px-3 py-1 rounded-lg transition-all cursor-pointer ${
                    pricingScheme === 'flat'
                      ? 'bg-purple-600 text-white font-extrabold shadow'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Harga Tunggal (Flat)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
              <div>
                <label className="block text-[10.5px] font-bold text-cyan-300 mb-1">
                  HPP Tebus Modal (Rp)
                </label>
                <input
                  type="number"
                  min="0"
                  step="100"
                  placeholder="Cth: 15000"
                  value={hpp}
                  onChange={(e) => setHpp(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-cyan-300 font-mono font-bold text-xs"
                />
              </div>

              {pricingScheme === 'flat' ? (
                <div className="sm:col-span-3">
                  <label className="block text-[10.5px] font-bold text-emerald-300 mb-1">
                    Harga Jual Flat (Rp)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    placeholder="Cth: 20000"
                    value={flatPrice}
                    onChange={(e) => setFlatPrice(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-emerald-300 font-mono font-bold text-xs"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-[10.5px] font-bold text-slate-300 mb-1">
                      Tier 1: Grosir Besar (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      placeholder="Cth: 18500"
                      value={pricePangkalan}
                      onChange={(e) => setPricePangkalan(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-slate-200 font-mono font-bold text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-bold text-amber-300 mb-1">
                      Tier 2: Semi-Grosir (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      placeholder="Cth: 19500"
                      value={priceToko}
                      onChange={(e) => setPriceToko(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-amber-300 font-mono font-black text-xs"
                    />
                  </div>

                  <div>
                    <label className="block text-[10.5px] font-bold text-emerald-300 mb-1">
                      Tier 3: Toko / Warung (Rp)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="500"
                      placeholder="Cth: 21000"
                      value={priceRetail}
                      onChange={(e) => setPriceRetail(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-slate-700 text-emerald-300 font-mono font-bold text-xs"
                    />
                  </div>
                </>
              )}
            </div>
          </div>

          </div>

          {/* Modal Actions */}
          <div className="p-4 bg-slate-950/90 border-t border-slate-800 flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold cursor-pointer transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-purple-500 via-indigo-600 to-purple-600 hover:from-purple-400 hover:to-indigo-500 text-white text-xs font-black shadow-[0_0_12px_rgba(168,85,247,0.4)] cursor-pointer flex items-center gap-1.5 transition-all"
            >
              <i className="fa-solid fa-check"></i>
              <span>{initialProduct ? 'Simpan Perubahan SKU' : 'Simpan Master Produk'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

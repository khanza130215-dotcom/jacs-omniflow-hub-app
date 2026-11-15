import React from 'react';

export interface CategoryBadgeConfig {
  label: string;
  className: string;
  dotColor: string;
}

/**
 * Returns color classes and canonical label for the 6 distributor categories:
 * - Food & Beverages: Hijau
 * - Non-Food: Biru Muda
 * - Rokok / Tobacco: Merah Marun
 * - Elektronik: Biru Navy
 * - ATK: Oranye
 * - Fashion: Ungu
 */
export const getCategoryBadgeConfig = (category?: string): CategoryBadgeConfig => {
  const cat = (category || '').toLowerCase().trim();

  // 1. Food & Beverages -> Hijau
  if (
    cat.includes('food') ||
    cat.includes('beverage') ||
    cat.includes('makanan') ||
    cat.includes('minuman') ||
    cat.includes('sembako') ||
    cat.includes('galon') ||
    cat.includes('beras') ||
    cat.includes('minyak')
  ) {
    return {
      label: 'Food & Beverages',
      className: 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:border-emerald-300',
      dotColor: 'bg-emerald-400 [body.light-theme_&]:bg-emerald-600',
    };
  }

  // 2. Non-Food & Personal Care -> Biru Muda
  if (
    cat.includes('non-food') ||
    cat.includes('personal') ||
    cat.includes('care') ||
    cat.includes('homecare') ||
    cat.includes('sabun') ||
    cat.includes('deterjen') ||
    cat.includes('pembersih') ||
    cat.includes('shampo')
  ) {
    return {
      label: 'Non-Food',
      className: 'bg-sky-500/20 text-sky-300 border border-sky-400/40 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-700 [body.light-theme_&]:border-sky-300',
      dotColor: 'bg-sky-400 [body.light-theme_&]:bg-sky-600',
    };
  }

  // 3. Rokok / Tobacco -> Merah Marun
  if (
    cat.includes('rokok') ||
    cat.includes('tobacco') ||
    cat.includes('kretek') ||
    cat.includes('cerutu') ||
    cat.includes('slop')
  ) {
    return {
      label: 'Rokok / Tobacco',
      className: 'bg-[#4a0e17] text-rose-200 border border-rose-700/60 shadow-xs [body.light-theme_&]:bg-rose-100 [body.light-theme_&]:text-rose-900 [body.light-theme_&]:border-rose-400',
      dotColor: 'bg-rose-400 [body.light-theme_&]:bg-rose-600',
    };
  }

  // 4. Elektronik & Gadget -> Biru Navy
  if (
    cat.includes('elektronik') ||
    cat.includes('gadget') ||
    cat.includes('listrik') ||
    cat.includes('lampu') ||
    cat.includes('kabel') ||
    cat.includes('dispenser')
  ) {
    return {
      label: 'Elektronik',
      className: 'bg-[#0c1e3d] text-blue-300 border border-blue-600/50 shadow-xs [body.light-theme_&]:bg-blue-100 [body.light-theme_&]:text-blue-900 [body.light-theme_&]:border-blue-400',
      dotColor: 'bg-blue-400 [body.light-theme_&]:bg-blue-600',
    };
  }

  // 5. Alat Tulis & Kantor (ATK) -> Oranye
  if (
    cat.includes('atk') ||
    cat.includes('tulis') ||
    cat.includes('kantor') ||
    cat.includes('kertas') ||
    cat.includes('pulpen') ||
    cat.includes('buku')
  ) {
    return {
      label: 'ATK',
      className: 'bg-orange-500/20 text-orange-300 border border-orange-500/40 [body.light-theme_&]:bg-orange-50 [body.light-theme_&]:text-orange-700 [body.light-theme_&]:border-orange-300',
      dotColor: 'bg-orange-400 [body.light-theme_&]:bg-orange-600',
    };
  }

  // 6. Fashion & Tekstil -> Ungu
  if (
    cat.includes('fashion') ||
    cat.includes('tekstil') ||
    cat.includes('pakaian') ||
    cat.includes('kaos') ||
    cat.includes('sandal') ||
    cat.includes('handuk')
  ) {
    return {
      label: 'Fashion',
      className: 'bg-purple-500/20 text-purple-300 border border-purple-500/40 [body.light-theme_&]:bg-purple-50 [body.light-theme_&]:text-purple-700 [body.light-theme_&]:border-purple-300',
      dotColor: 'bg-purple-400 [body.light-theme_&]:bg-purple-600',
    };
  }

  // Default fallback
  return {
    label: category || 'General',
    className: 'bg-slate-800 text-slate-300 border border-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:border-slate-300',
    dotColor: 'bg-slate-400 [body.light-theme_&]:bg-slate-500',
  };
};

export interface ProductCategoryBadgeProps {
  category?: string;
  className?: string;
  short?: boolean;
}

export const ProductCategoryBadge: React.FC<ProductCategoryBadgeProps> = ({
  category,
  className = '',
  short = false,
}) => {
  const config = getCategoryBadgeConfig(category);
  const displayText = short ? config.label.split(' ')[0] : config.label;

  return (
    <span
      className={`inline-flex items-center gap-1 text-[9px] font-bold px-1.5 py-0.2 rounded-md shrink-0 tracking-tight ${config.className} ${className}`}
      title={`Kategori: ${config.label}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${config.dotColor}`} />
      <span>{displayText}</span>
    </span>
  );
};

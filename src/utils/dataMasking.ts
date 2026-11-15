/**
 * Data Masking utility for Anti-Data Extraction / Read-Only Showcase
 */
export function maskPhone(phone?: string): string {
  if (!phone) return '0812-****-4521';
  const clean = phone.replace(/\D/g, '');
  if (clean.length < 8) return '0812-****-4521';
  const prefix = clean.slice(0, 4);
  const suffix = clean.slice(-4);
  return `${prefix}-****-${suffix}`;
}

export function maskHpp(hpp?: number): string {
  return 'Rp ••••••';
}

export function maskCustomerName(name?: string, index?: number): string {
  if (!name) return 'Toko Mitra Simulasi';
  const hash = (index || Math.floor(Math.random() * 900) + 100);
  return `Toko Mitra Simulasi #${hash}`;
}

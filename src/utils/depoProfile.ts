export interface DepoBusinessProfile {
  name: string;
  address: string;
  nib: string;
  npwp: string;
  phone: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  staticQrisString?: string;
  staticQrisPreviewUrl?: string;
  logoUrl?: string;
  deliveryZones?: string[];
}

export const DEPO_PROFILE_UPDATED_EVENT = 'jacs_depo_profile_updated';

export const DEFAULT_DELIVERY_ZONES: string[] = [
  'Zona Pusat / Kota',
  'Rayon Utara',
  'Rayon Selatan',
];

export const DEFAULT_DEPO_PROFILE: DepoBusinessProfile = {
  name: 'PT CAKRAWALA HALILINTAR',
  address: 'Jl. Perintis Kemerdekaan KM 9, Tamalanrea, Makassar, Sulawesi Selatan 90245',
  nib: '9120003482194',
  npwp: '01.892.482.3-409.000',
  phone: '0812-9988-7711',
  bankName: 'BCA (Bank Central Asia)',
  bankAccount: '8090-1234-5678',
  bankHolder: 'PT CAKRAWALA HALILINTAR',
  staticQrisString: '',
  staticQrisPreviewUrl: '',
  logoUrl: '',
  deliveryZones: DEFAULT_DELIVERY_ZONES,
};

export const getCompanyLogoUrl = (): string => {
  try {
    const storedLogo = localStorage.getItem('jacs_logo_url');
    if (storedLogo !== null) return storedLogo;
    const savedProfile = localStorage.getItem('jacs_depo_profile');
    if (savedProfile) {
      const parsed = JSON.parse(savedProfile);
      if (typeof parsed?.logoUrl === 'string') return parsed.logoUrl;
    }
  } catch {
    // fallback
  }
  return '/assets/logo-jacs-enterprise.png';
};

export const getDepoProfile = (): DepoBusinessProfile => {
  try {
    const saved = localStorage.getItem('jacs_depo_profile');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.name === 'JacS DepoHub Pro' || !parsed.name) {
        parsed.name = 'PT CAKRAWALA HALILINTAR';
      }
      const zones =
        Array.isArray(parsed.deliveryZones) && parsed.deliveryZones.length > 0
          ? parsed.deliveryZones
          : DEFAULT_DELIVERY_ZONES;
      return { ...DEFAULT_DEPO_PROFILE, ...parsed, deliveryZones: zones };
    }
  } catch {
    // fallback
  }
  return DEFAULT_DEPO_PROFILE;
};

export const saveDepoProfile = (profile: DepoBusinessProfile) => {
  try {
    localStorage.setItem('jacs_depo_profile', JSON.stringify(profile));
    localStorage.setItem('jacs_company_customized', 'true');
    localStorage.setItem('wa_setting_depo_name', profile.name);
    localStorage.setItem(
      'wa_setting_bank_account',
      `${profile.bankName} ${profile.bankAccount} (a/n ${profile.bankHolder})`
    );
    if (typeof profile.logoUrl === 'string') {
      localStorage.setItem('jacs_logo_url', profile.logoUrl);
    }
    window.dispatchEvent(new CustomEvent(DEPO_PROFILE_UPDATED_EVENT, { detail: profile }));
  } catch {
    // ignore
  }
};

export interface LoginBrandingInfo {
  title: string;
  logoUrl: string;
  isCustomCompany: boolean;
}

export const getLoginBranding = (): LoginBrandingInfo => {
  try {
    const profile = getDepoProfile();
    const storedLogo = localStorage.getItem('jacs_logo_url');
    const resolvedLogo =
      storedLogo !== null
        ? storedLogo.trim()
        : (profile.logoUrl || '').trim() || '/assets/logo-jacs-enterprise.png';

    const rawTitle = (profile.name || DEFAULT_DEPO_PROFILE.name).trim();
    const safeTitle =
      rawTitle.toLowerCase() === 'omniflow hub' ? DEFAULT_DEPO_PROFILE.name : rawTitle;

    return {
      title: safeTitle,
      logoUrl: resolvedLogo,
      isCustomCompany: true,
    };
  } catch {
    return {
      title: DEFAULT_DEPO_PROFILE.name,
      logoUrl: '/assets/logo-jacs-enterprise.png',
      isCustomCompany: false,
    };
  }
};

export const getSuperAdminPin = (): string => {
  try {
    return localStorage.getItem('jacs_super_admin_pin') || '9999';
  } catch {
    return '9999';
  }
};

export const setSuperAdminPin = (newPin: string): void => {
  try {
    localStorage.setItem('jacs_super_admin_pin', newPin.trim());
  } catch {
    // ignore
  }
};

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
}

export const OMNIFLOW_SUPABASE_TABLES = {
  products: 'products',
  customers: 'customers',
  orders: 'orders',
  invoices: 'invoices',
  fleetShipments: 'fleet_shipments',
  stockMutations: 'stock_mutations',
  staffAttendance: 'staff_attendance',
  stateSnapshots: 'omniflow_state_snapshots',
} as const;

const isPlaceholderValue = (val: string): boolean => {
  const lower = val.trim().toLowerCase();
  if (!lower) return true;
  return (
    lower.includes('your_supabase') ||
    lower.includes('my_supabase') ||
    lower.includes('example.supabase.co') ||
    lower === 'placeholder'
  );
};

/**
 * Safely reads Supabase client credentials from Vite environment variables.
 * Returns null if VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY are missing/unset.
 */
export const getSupabaseConfig = (): SupabaseEnvConfig | null => {
  const rawUrl = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '';
  const rawAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';

  if (isPlaceholderValue(rawUrl) || isPlaceholderValue(rawAnonKey)) {
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
  } catch {
    return null;
  }

  return {
    url: rawUrl,
    anonKey: rawAnonKey,
  };
};

export const isSupabaseConfigured = (): boolean => getSupabaseConfig() !== null;

let cachedClient: SupabaseClient | null = null;

export const getSupabaseClient = (): SupabaseClient | null => {
  if (cachedClient) return cachedClient;
  const config = getSupabaseConfig();
  if (!config) return null;

  cachedClient = createClient(config.url, config.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });

  return cachedClient;
};

/**
 * Singleton Supabase client (null when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are not set).
 */
export const supabase: SupabaseClient | null = getSupabaseClient();

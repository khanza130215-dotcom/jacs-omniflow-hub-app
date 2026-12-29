-- ============================================================================
-- OMNIFLOW HUB — SERVER-SIDE AUTHENTICATION & PIN MAINTENANCE TABLES
-- ============================================================================
-- Jalankan script ini di Supabase SQL Editor (aman / idempotent dijalankan ulang).
-- Seluruh tabel dikunci dengan Row Level Security (RLS) TANPA policy anon/public,
-- sehingga hanya backend server (Vercel Serverless / Google AI Studio server.ts)
-- dengan SUPABASE_SERVICE_ROLE_KEY yang dapat membaca atau menulis data akun & PIN.
-- ============================================================================

-- 1. Tabel Akun Pengguna & Hash PIN (scrypt + random salt per user)
CREATE TABLE IF NOT EXISTS public.app_auth_users (
  user_id_key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (
    role IN (
      'DEVELOPER',
      'SUPER_ADMIN',
      'OWNER',
      'MANAGER',
      'KANVASER',
      'GUDANG',
      'FINANCE',
      'HRD',
      'CASHIER'
    )
  ),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED')),
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  needs_review BOOLEAN NOT NULL DEFAULT FALSE,
  last_pin_updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_auth_users_role ON public.app_auth_users (role);
CREATE INDEX IF NOT EXISTS idx_app_auth_users_status ON public.app_auth_users (status);

-- 2. Tabel Log Maintenance PIN & Audit Percobaan Gagal
CREATE TABLE IF NOT EXISTS public.app_pin_maintenance_logs (
  id TEXT PRIMARY KEY,
  timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  action TEXT NOT NULL CHECK (
    action IN (
      'CREATE_ACCOUNT',
      'REVISE_PIN',
      'RESET_PIN',
      'LOCK_ACCOUNT',
      'UNLOCK_ACCOUNT',
      'DELETE_ACCOUNT',
      'FAILED_LOGIN_ALERT'
    )
  ),
  target_user_id TEXT NOT NULL,
  actor_user_id TEXT NOT NULL,
  detail TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_app_pin_logs_timestamp ON public.app_pin_maintenance_logs (timestamp DESC);

-- 3. Tabel Token Sesi yang Di-logout (Revocation List lintas serverless lambda)
CREATE TABLE IF NOT EXISTS public.app_revoked_tokens (
  token_digest TEXT PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_app_revoked_tokens_exp ON public.app_revoked_tokens (expires_at);

-- 4. Tabel State Runtime Auth (signing secret terkelola server & counter lockout)
CREATE TABLE IF NOT EXISTS public.app_auth_runtime_state (
  id TEXT PRIMARY KEY,
  session_secret TEXT NOT NULL,
  superadmin_failed_attempts INTEGER NOT NULL DEFAULT 0,
  superadmin_locked_until BIGINT NOT NULL DEFAULT 0,
  dev_failed_attempts JSONB NOT NULL DEFAULT '{}'::jsonb,
  locked_dev_user_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Tabel Foto Profil Pengguna (data URL terkompresi JPG/PNG/WebP, privat per user)
CREATE TABLE IF NOT EXISTS public.app_user_avatars (
  user_id_key TEXT PRIMARY KEY,
  avatar_data_url TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- AKTIFKAN ROW LEVEL SECURITY (SERVER-ONLY VIA SERVICE ROLE KEY)
-- ============================================================================
ALTER TABLE public.app_auth_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_pin_maintenance_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_revoked_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_auth_runtime_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_user_avatars ENABLE ROW LEVEL SECURITY;

-- Hapus policy publik jika ada sebelumnya agar tabel benar-benar privat
DROP POLICY IF EXISTS "public_read_app_auth_users" ON public.app_auth_users;
DROP POLICY IF EXISTS "public_write_app_auth_users" ON public.app_auth_users;
DROP POLICY IF EXISTS "public_read_app_pin_maintenance_logs" ON public.app_pin_maintenance_logs;
DROP POLICY IF EXISTS "public_write_app_pin_maintenance_logs" ON public.app_pin_maintenance_logs;
DROP POLICY IF EXISTS "public_read_app_revoked_tokens" ON public.app_revoked_tokens;
DROP POLICY IF EXISTS "public_write_app_revoked_tokens" ON public.app_revoked_tokens;
DROP POLICY IF EXISTS "public_read_app_auth_runtime_state" ON public.app_auth_runtime_state;
DROP POLICY IF EXISTS "public_write_app_auth_runtime_state" ON public.app_auth_runtime_state;
DROP POLICY IF EXISTS "public_read_app_user_avatars" ON public.app_user_avatars;
DROP POLICY IF EXISTS "public_write_app_user_avatars" ON public.app_user_avatars;

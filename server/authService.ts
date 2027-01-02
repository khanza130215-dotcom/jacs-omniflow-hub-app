import type { IncomingMessage, ServerResponse } from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export type ServerUserRole =
  | 'DEVELOPER'
  | 'SUPER_ADMIN'
  | 'OWNER'
  | 'MANAGER'
  | 'KANVASER'
  | 'GUDANG'
  | 'FINANCE'
  | 'HRD'
  | 'CASHIER';

const ALLOWED_SERVER_ROLES: ReadonlySet<ServerUserRole> = new Set([
  'DEVELOPER',
  'SUPER_ADMIN',
  'OWNER',
  'MANAGER',
  'KANVASER',
  'GUDANG',
  'FINANCE',
  'HRD',
  'CASHIER',
]);

const PRIVILEGED_ADMIN_ROLES: ReadonlySet<ServerUserRole> = new Set([
  'DEVELOPER',
  'SUPER_ADMIN',
  'OWNER',
  'MANAGER',
]);

export interface StoredAuthRecord {
  userId: string;
  fullName: string;
  role: ServerUserRole;
  status: 'ACTIVE' | 'LOCKED';
  salt: string;
  hash: string;
  failedAttempts: number;
  needsReview: boolean;
  lastPinUpdatedAt: string;
  createdAt: string;
}

export type PinMaintenanceAction =
  | 'CREATE_ACCOUNT'
  | 'REVISE_PIN'
  | 'RESET_PIN'
  | 'LOCK_ACCOUNT'
  | 'UNLOCK_ACCOUNT'
  | 'DELETE_ACCOUNT'
  | 'FAILED_LOGIN_ALERT';

export interface PinMaintenanceLogEntry {
  id: string;
  timestamp: string;
  action: PinMaintenanceAction;
  targetUserId: string;
  actorUserId: string;
  detail: string;
}

interface SessionPayload {
  userId: string;
  role: ServerUserRole;
  iat: number;
  exp: number;
}

interface RuntimeAuthState {
  sessionSecret: string;
  superadminFailedAttempts: number;
  superadminLockedUntil: number;
  devFailedAttempts: Record<string, number>;
  lockedDevUserIds: string[];
}

export type AuthStorageMode = 'supabase' | 'local-file' | 'memory';

const MAX_FAILED_PIN_ATTEMPTS = 5;
const SUPERADMIN_LOCKOUT_MS = 15 * 60 * 1000;
const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12 jam
const MAX_LOGS = 200;

const TABLES = {
  users: 'app_auth_users',
  logs: 'app_pin_maintenance_logs',
  revokedTokens: 'app_revoked_tokens',
  runtimeState: 'app_auth_runtime_state',
  avatars: 'app_user_avatars',
} as const;

const RUNTIME_STATE_ID = 'primary';
const AUTH_DATA_DIR = path.resolve(process.cwd(), '.data');
const AUTH_USERS_FILE = path.join(AUTH_DATA_DIR, 'auth-users.json');
const PIN_LOGS_FILE = path.join(AUTH_DATA_DIR, 'pin-maintenance-logs.json');
const USER_AVATARS_FILE = path.join(AUTH_DATA_DIR, 'user-avatars.json');
const MAX_AVATAR_BYTES = 512 * 1024; // 512 KB cap after client compression
const ALLOWED_AVATAR_DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const isVercelRuntime = Boolean(process.env.VERCEL);

// In-memory fallback stores (used when Supabase service role key is absent or tables aren't initialized yet)
let memoryUsers: StoredAuthRecord[] | null = null;
let memoryLogs: PinMaintenanceLogEntry[] | null = null;
let memoryAvatars: Record<string, { avatarDataUrl: string; updatedAt: string }> | null = null;
let warnedMissingAvatarTable = false;
const memoryRevokedDigests = new Set<string>();
let memoryRuntimeState: RuntimeAuthState = {
  sessionSecret: process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex'),
  superadminFailedAttempts: 0,
  superadminLockedUntil: 0,
  devFailedAttempts: {},
  lockedDevUserIds: [],
};

let supabaseAdminClient: SupabaseClient | null | undefined;
let supabaseUnavailableReason: string | null = null;
let cachedSuperadminDigest: { source: string; salt: string; hash: string } | null = null;
let warnedMissingTables = false;

function isPlaceholderValue(val: string): boolean {
  const lower = val.trim().toLowerCase();
  return (
    !lower ||
    lower.includes('your_supabase') ||
    lower.includes('my_supabase') ||
    lower.includes('example.supabase.co') ||
    lower === '""' ||
    lower === "''"
  );
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (supabaseAdminClient !== undefined) return supabaseAdminClient;

  const rawUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();

  if (isPlaceholderValue(rawUrl) || isPlaceholderValue(serviceKey)) {
    supabaseAdminClient = null;
    supabaseUnavailableReason = !serviceKey
      ? 'missing_service_role_key'
      : 'missing_supabase_url';
    return null;
  }

  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      supabaseAdminClient = null;
      supabaseUnavailableReason = 'invalid_supabase_url';
      return null;
    }
    supabaseAdminClient = createClient(rawUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
    supabaseUnavailableReason = null;
    return supabaseAdminClient;
  } catch {
    supabaseAdminClient = null;
    supabaseUnavailableReason = 'invalid_supabase_url';
    return null;
  }
}

function isMissingTableError(error: any): boolean {
  const code = String(error?.code || '');
  const message = String(error?.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('does not exist') ||
    message.includes('could not find the table')
  );
}

function noteSupabaseError(context: string, error: any): void {
  if (isMissingTableError(error)) {
    supabaseUnavailableReason = 'missing_auth_tables';
    if (!warnedMissingTables) {
      warnedMissingTables = true;
      console.warn(
        `[AuthStore] Tabel autentikasi Supabase belum dibuat (${context}). Jalankan supabase/auth_tables.sql di SQL Editor Supabase.`
      );
    }
    return;
  }
  console.warn(`[AuthStore] Supabase error (${context}):`, error?.message || error);
}

function canUseLocalDisk(): boolean {
  return !isVercelRuntime;
}

function ensureMemoryUsersLoaded(): StoredAuthRecord[] {
  if (memoryUsers !== null) return memoryUsers;
  if (!canUseLocalDisk()) {
    memoryUsers = [];
    return memoryUsers;
  }
  try {
    if (!fs.existsSync(AUTH_USERS_FILE)) {
      memoryUsers = [];
      return memoryUsers;
    }
    const raw = fs.readFileSync(AUTH_USERS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      memoryUsers = [];
      return memoryUsers;
    }
    memoryUsers = parsed
      .filter(
        (u) =>
          Boolean(u) &&
          typeof u.userId === 'string' &&
          typeof u.role === 'string' &&
          ALLOWED_SERVER_ROLES.has(u.role as ServerUserRole) &&
          typeof u.salt === 'string' &&
          typeof u.hash === 'string'
      )
      .map((u) => {
        const createdAt = typeof u.createdAt === 'string' ? u.createdAt : new Date().toISOString();
        return {
          userId: u.userId,
          fullName: typeof u.fullName === 'string' && u.fullName.trim() ? u.fullName.trim() : u.userId,
          role: u.role as ServerUserRole,
          status: u.status === 'LOCKED' ? 'LOCKED' : 'ACTIVE',
          salt: u.salt,
          hash: u.hash,
          failedAttempts: typeof u.failedAttempts === 'number' ? u.failedAttempts : 0,
          needsReview: Boolean(u.needsReview),
          lastPinUpdatedAt: typeof u.lastPinUpdatedAt === 'string' ? u.lastPinUpdatedAt : createdAt,
          createdAt,
        };
      });
  } catch {
    memoryUsers = [];
  }
  return memoryUsers;
}

function persistLocalUsers(records: StoredAuthRecord[]): void {
  memoryUsers = records;
  if (!canUseLocalDisk()) return;
  try {
    if (!fs.existsSync(AUTH_DATA_DIR)) {
      fs.mkdirSync(AUTH_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(AUTH_USERS_FILE, JSON.stringify(records, null, 2), 'utf8');
  } catch {
    // fallback in memory
  }
}

function ensureMemoryLogsLoaded(): PinMaintenanceLogEntry[] {
  if (memoryLogs !== null) return memoryLogs;
  if (!canUseLocalDisk()) {
    memoryLogs = [];
    return memoryLogs;
  }
  try {
    if (!fs.existsSync(PIN_LOGS_FILE)) {
      memoryLogs = [];
      return memoryLogs;
    }
    const raw = fs.readFileSync(PIN_LOGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    memoryLogs = Array.isArray(parsed) ? parsed.slice(0, MAX_LOGS) : [];
  } catch {
    memoryLogs = [];
  }
  return memoryLogs;
}

function persistLocalLogs(entries: PinMaintenanceLogEntry[]): void {
  memoryLogs = entries.slice(0, MAX_LOGS);
  if (!canUseLocalDisk()) return;
  try {
    if (!fs.existsSync(AUTH_DATA_DIR)) {
      fs.mkdirSync(AUTH_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(PIN_LOGS_FILE, JSON.stringify(memoryLogs, null, 2), 'utf8');
  } catch {
    // fallback in memory
  }
}

function mapRowToAuthRecord(row: any): StoredAuthRecord {
  const createdAt = typeof row.created_at === 'string' ? row.created_at : new Date().toISOString();
  const role = ALLOWED_SERVER_ROLES.has(row.role as ServerUserRole)
    ? (row.role as ServerUserRole)
    : 'CASHIER';
  return {
    userId: String(row.user_id),
    fullName: typeof row.full_name === 'string' && row.full_name.trim() ? row.full_name.trim() : String(row.user_id),
    role,
    status: row.status === 'LOCKED' ? 'LOCKED' : 'ACTIVE',
    salt: String(row.salt),
    hash: String(row.password_hash),
    failedAttempts: Number(row.failed_attempts) || 0,
    needsReview: Boolean(row.needs_review),
    lastPinUpdatedAt: typeof row.last_pin_updated_at === 'string' ? row.last_pin_updated_at : createdAt,
    createdAt,
  };
}

function mapAuthRecordToRow(record: StoredAuthRecord) {
  return {
    user_id_key: record.userId.toLowerCase(),
    user_id: record.userId,
    full_name: record.fullName,
    role: record.role,
    status: record.status,
    salt: record.salt,
    password_hash: record.hash,
    failed_attempts: record.failedAttempts,
    needs_review: record.needsReview,
    last_pin_updated_at: record.lastPinUpdatedAt,
    created_at: record.createdAt,
    updated_at: new Date().toISOString(),
  };
}

function mapRowToLogEntry(row: any): PinMaintenanceLogEntry {
  return {
    id: String(row.id),
    timestamp: typeof row.timestamp === 'string' ? row.timestamp : new Date().toISOString(),
    action: String(row.action) as PinMaintenanceAction,
    targetUserId: String(row.target_user_id || ''),
    actorUserId: String(row.actor_user_id || ''),
    detail: String(row.detail || ''),
  };
}

async function listAuthUsers(): Promise<StoredAuthRecord[]> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb
      .from(TABLES.users)
      .select('*')
      .order('created_at', { ascending: true });
    if (!error && Array.isArray(data)) {
      return data.map(mapRowToAuthRecord);
    }
    if (error) noteSupabaseError('listAuthUsers', error);
  }
  return ensureMemoryUsersLoaded();
}

async function findAuthUser(userId: string): Promise<StoredAuthRecord | null> {
  const key = userId.trim().toLowerCase();
  if (!key) return null;
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb
      .from(TABLES.users)
      .select('*')
      .eq('user_id_key', key)
      .maybeSingle();
    if (!error) {
      return data ? mapRowToAuthRecord(data) : null;
    }
    noteSupabaseError('findAuthUser', error);
  }
  const users = ensureMemoryUsersLoaded();
  return users.find((u) => u.userId.toLowerCase() === key) || null;
}

async function saveAuthUser(record: StoredAuthRecord): Promise<void> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb
      .from(TABLES.users)
      .upsert(mapAuthRecordToRow(record), { onConflict: 'user_id_key' });
    if (!error) return;
    noteSupabaseError('saveAuthUser', error);
  }
  const users = [...ensureMemoryUsersLoaded()];
  const idx = users.findIndex((u) => u.userId.toLowerCase() === record.userId.toLowerCase());
  if (idx >= 0) {
    users[idx] = record;
  } else {
    users.push(record);
  }
  persistLocalUsers(users);
}

async function deleteAuthUser(userId: string): Promise<void> {
  const key = userId.trim().toLowerCase();
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from(TABLES.users).delete().eq('user_id_key', key);
    if (!error) return;
    noteSupabaseError('deleteAuthUser', error);
  }
  const nextUsers = ensureMemoryUsersLoaded().filter((u) => u.userId.toLowerCase() !== key);
  persistLocalUsers(nextUsers);
}

function ensureMemoryAvatarsLoaded(): Record<string, { avatarDataUrl: string; updatedAt: string }> {
  if (memoryAvatars !== null) return memoryAvatars;
  if (!canUseLocalDisk()) {
    const empty: Record<string, { avatarDataUrl: string; updatedAt: string }> = {};
    memoryAvatars = empty;
    return empty;
  }
  try {
    if (!fs.existsSync(USER_AVATARS_FILE)) {
      const empty: Record<string, { avatarDataUrl: string; updatedAt: string }> = {};
      memoryAvatars = empty;
      return empty;
    }
    const raw = fs.readFileSync(USER_AVATARS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    const loaded: Record<string, { avatarDataUrl: string; updatedAt: string }> =
      parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    memoryAvatars = loaded;
    return loaded;
  } catch {
    const empty: Record<string, { avatarDataUrl: string; updatedAt: string }> = {};
    memoryAvatars = empty;
    return empty;
  }
}

function persistLocalAvatars(map: Record<string, { avatarDataUrl: string; updatedAt: string }>): void {
  memoryAvatars = map;
  if (!canUseLocalDisk()) return;
  try {
    if (!fs.existsSync(AUTH_DATA_DIR)) {
      fs.mkdirSync(AUTH_DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(USER_AVATARS_FILE, JSON.stringify(map, null, 2), 'utf8');
  } catch {
    // fallback in memory
  }
}

function noteAvatarSupabaseError(context: string, error: any): void {
  if (isMissingTableError(error)) {
    if (!warnedMissingAvatarTable) {
      warnedMissingAvatarTable = true;
      console.warn(
        `[AvatarStore] Tabel app_user_avatars belum dibuat di Supabase (${context}). Jalankan supabase/auth_tables.sql di SQL Editor Supabase.`
      );
    }
    return;
  }
  console.warn(`[AvatarStore] Supabase error (${context}):`, error?.message || error);
}

function validateAvatarDataUrl(
  raw: unknown
): { ok: true; value: string } | { ok: false; message: string } {
  if (typeof raw !== 'string') {
    return { ok: false, message: 'Format foto profil tidak valid.' };
  }
  const trimmed = raw.trim();
  const match = ALLOWED_AVATAR_DATA_URL_RE.exec(trimmed);
  if (!match) {
    return {
      ok: false,
      message: 'Format foto harus JPG, PNG, atau WebP.',
    };
  }
  const base64Data = match[2];
  const byteSize = Math.floor((base64Data.length * 3) / 4);
  if (byteSize <= 0 || byteSize > MAX_AVATAR_BYTES) {
    return {
      ok: false,
      message: 'Ukuran foto setelah kompresi terlalu besar (maks. 512 KB).',
    };
  }
  return { ok: true, value: trimmed };
}

async function getUserAvatar(userId: string): Promise<string | null> {
  const key = userId.trim().toLowerCase();
  if (!key) return null;
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb
      .from(TABLES.avatars)
      .select('avatar_data_url')
      .eq('user_id_key', key)
      .maybeSingle();
    if (!error) {
      return typeof data?.avatar_data_url === 'string' && data.avatar_data_url.trim()
        ? data.avatar_data_url.trim()
        : null;
    }
    noteAvatarSupabaseError('getUserAvatar', error);
  }
  const map = ensureMemoryAvatarsLoaded();
  return map[key]?.avatarDataUrl || null;
}

async function saveUserAvatar(
  userId: string,
  avatarDataUrl: string
): Promise<AuthStorageMode> {
  const key = userId.trim().toLowerCase();
  const nowIso = new Date().toISOString();
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from(TABLES.avatars).upsert(
      {
        user_id_key: key,
        avatar_data_url: avatarDataUrl,
        updated_at: nowIso,
      },
      { onConflict: 'user_id_key' }
    );
    if (!error) return 'supabase';
    noteAvatarSupabaseError('saveUserAvatar', error);
  }
  const map = { ...ensureMemoryAvatarsLoaded() };
  map[key] = { avatarDataUrl, updatedAt: nowIso };
  persistLocalAvatars(map);
  return canUseLocalDisk() ? 'local-file' : 'memory';
}

async function deleteUserAvatar(userId: string): Promise<AuthStorageMode> {
  const key = userId.trim().toLowerCase();
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from(TABLES.avatars).delete().eq('user_id_key', key);
    if (!error) return 'supabase';
    noteAvatarSupabaseError('deleteUserAvatar', error);
  }
  const map = { ...ensureMemoryAvatarsLoaded() };
  delete map[key];
  persistLocalAvatars(map);
  return canUseLocalDisk() ? 'local-file' : 'memory';
}

async function listPinLogs(): Promise<PinMaintenanceLogEntry[]> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb
      .from(TABLES.logs)
      .select('*')
      .order('timestamp', { ascending: false })
      .limit(MAX_LOGS);
    if (!error && Array.isArray(data)) {
      return data.map(mapRowToLogEntry);
    }
    if (error) noteSupabaseError('listPinLogs', error);
  }
  return ensureMemoryLogsLoaded();
}

async function appendPinMaintenanceLog(
  action: PinMaintenanceAction,
  targetUserId: string,
  actorUserId: string,
  detail: string
): Promise<PinMaintenanceLogEntry> {
  const entry: PinMaintenanceLogEntry = {
    id: `LOG-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    action,
    targetUserId,
    actorUserId,
    detail,
  };
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from(TABLES.logs).insert({
      id: entry.id,
      timestamp: entry.timestamp,
      action: entry.action,
      target_user_id: entry.targetUserId,
      actor_user_id: entry.actorUserId,
      detail: entry.detail,
    });
    if (!error) return entry;
    noteSupabaseError('appendPinMaintenanceLog', error);
  }
  const current = ensureMemoryLogsLoaded();
  persistLocalLogs([entry, ...current]);
  return entry;
}

async function getRuntimeState(): Promise<RuntimeAuthState> {
  const envSessionSecret = (process.env.SESSION_SECRET || '').trim();
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb
      .from(TABLES.runtimeState)
      .select('*')
      .eq('id', RUNTIME_STATE_ID)
      .maybeSingle();

    if (!error) {
      if (data) {
        const persistedSecret =
          envSessionSecret ||
          (typeof data.session_secret === 'string' && data.session_secret.length >= 32
            ? data.session_secret
            : crypto.randomBytes(32).toString('hex'));

        const state: RuntimeAuthState = {
          sessionSecret: persistedSecret,
          superadminFailedAttempts: Number(data.superadmin_failed_attempts) || 0,
          superadminLockedUntil: Number(data.superadmin_locked_until) || 0,
          devFailedAttempts:
            data.dev_failed_attempts && typeof data.dev_failed_attempts === 'object'
              ? (data.dev_failed_attempts as Record<string, number>)
              : {},
          lockedDevUserIds: Array.isArray(data.locked_dev_user_ids)
            ? data.locked_dev_user_ids.map(String)
            : [],
        };
        if (!envSessionSecret && data.session_secret !== persistedSecret) {
          await saveRuntimeState(state);
        }
        memoryRuntimeState = state;
        return state;
      }

      const initialSecret = envSessionSecret || crypto.randomBytes(32).toString('hex');
      const initialState: RuntimeAuthState = {
        sessionSecret: initialSecret,
        superadminFailedAttempts: 0,
        superadminLockedUntil: 0,
        devFailedAttempts: {},
        lockedDevUserIds: [],
      };
      await saveRuntimeState(initialState);
      memoryRuntimeState = initialState;
      return initialState;
    }
    noteSupabaseError('getRuntimeState', error);
  }
  if (envSessionSecret) {
    memoryRuntimeState.sessionSecret = envSessionSecret;
  }
  return memoryRuntimeState;
}

async function saveRuntimeState(state: RuntimeAuthState): Promise<void> {
  memoryRuntimeState = state;
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from(TABLES.runtimeState).upsert(
      {
        id: RUNTIME_STATE_ID,
        session_secret: state.sessionSecret,
        superadmin_failed_attempts: state.superadminFailedAttempts,
        superadmin_locked_until: state.superadminLockedUntil,
        dev_failed_attempts: state.devFailedAttempts,
        locked_dev_user_ids: state.lockedDevUserIds,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    );
    if (error) noteSupabaseError('saveRuntimeState', error);
  }
}

async function revokeToken(token: string, expMs: number): Promise<void> {
  const digest = tokenDigest(token);
  memoryRevokedDigests.add(digest);
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from(TABLES.revokedTokens).upsert(
      {
        token_digest: digest,
        expires_at: new Date(expMs).toISOString(),
      },
      { onConflict: 'token_digest' }
    );
    if (error) noteSupabaseError('revokeToken', error);
  }
}

async function isTokenRevoked(token: string): Promise<boolean> {
  const digest = tokenDigest(token);
  if (memoryRevokedDigests.has(digest)) return true;
  const sb = getSupabaseAdmin();
  if (sb) {
    const { data, error } = await sb
      .from(TABLES.revokedTokens)
      .select('token_digest')
      .eq('token_digest', digest)
      .maybeSingle();
    if (!error) return Boolean(data);
    noteSupabaseError('isTokenRevoked', error);
  }
  return false;
}

async function getStorageMode(): Promise<{ mode: AuthStorageMode; reason?: string }> {
  const sb = getSupabaseAdmin();
  if (sb) {
    const { error } = await sb.from(TABLES.users).select('user_id_key').limit(1);
    if (!error) {
      supabaseUnavailableReason = null;
      return { mode: 'supabase' };
    }
    noteSupabaseError('healthCheck', error);
    return {
      mode: canUseLocalDisk() ? 'local-file' : 'memory',
      reason: supabaseUnavailableReason || 'supabase_error',
    };
  }
  return {
    mode: canUseLocalDisk() ? 'local-file' : 'memory',
    reason: supabaseUnavailableReason || undefined,
  };
}

function hashPassword(password: string): { salt: string; hash: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verifyPasswordHash(password: string, salt: string, expectedHashHex: string): boolean {
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const expected = Buffer.from(expectedHashHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function constantTimeCompare(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function tokenDigest(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function signSessionToken(userId: string, role: ServerUserRole): Promise<string> {
  const runtimeState = await getRuntimeState();
  const now = Date.now();
  const payload: SessionPayload = {
    userId,
    role,
    iat: now,
    exp: now + SESSION_TTL_MS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sigB64 = crypto
    .createHmac('sha256', runtimeState.sessionSecret)
    .update(payloadB64)
    .digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    if (!token) return null;
    if (await isTokenRevoked(token)) return null;
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [payloadB64, sigB64] = parts;
    const runtimeState = await getRuntimeState();
    const expectedSigB64 = crypto
      .createHmac('sha256', runtimeState.sessionSecret)
      .update(payloadB64)
      .digest('base64url');
    const sigBuf = Buffer.from(sigB64, 'utf8');
    const expectedBuf = Buffer.from(expectedSigB64, 'utf8');
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SessionPayload;
    if (
      !parsed ||
      typeof parsed.userId !== 'string' ||
      !ALLOWED_SERVER_ROLES.has(parsed.role) ||
      typeof parsed.exp !== 'number' ||
      parsed.exp < Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function getEnvSuperadminSecret(): string {
  const isProd = process.env.NODE_ENV === 'production';
  const configured = (process.env.OMNIFLOW_SUPERADMIN_PIN || '').trim();
  if (configured) return configured;
  return !isProd ? 'Admin123' : '';
}

function getSuperadminDigest(): { salt: string; hash: string } | null {
  const secret = getEnvSuperadminSecret();
  if (!secret) return null;
  if (cachedSuperadminDigest && cachedSuperadminDigest.source === secret) {
    return { salt: cachedSuperadminDigest.salt, hash: cachedSuperadminDigest.hash };
  }
  const { salt, hash } = hashPassword(secret);
  cachedSuperadminDigest = { source: secret, salt, hash };
  return { salt, hash };
}

function hasEnvAdminConfigured(): boolean {
  return Boolean((process.env.OMNIFLOW_ADMIN_PASSWORD || '').trim());
}

function isDevPinModeActive(): boolean {
  const isProd = process.env.NODE_ENV === 'production';
  return !isProd || Boolean((process.env.OMNIFLOW_DEV_PIN || '').trim());
}

function getActiveDevPin(): string {
  const isProd = process.env.NODE_ENV === 'production';
  const configured = (process.env.OMNIFLOW_DEV_PIN || '').trim();
  if (configured) return configured;
  return !isProd ? '1234' : '';
}

function isValidUserId(userId: string): boolean {
  return /^[a-zA-Z0-9._@-]{2,64}$/.test(userId);
}

function inferDevRoleFromUserId(rawUserId: string): ServerUserRole {
  const normalized = rawUserId.toLowerCase();
  if (/gudang|warehouse/.test(normalized)) return 'GUDANG';
  if (/finance|akuntansi|\bar\b/.test(normalized)) return 'FINANCE';
  if (/hrd|\bhr\b/.test(normalized)) return 'HRD';
  if (/kanvas/.test(normalized)) return 'KANVASER';
  if (/sales|kasir|cashier/.test(normalized)) return 'CASHIER';
  if (/owner/.test(normalized)) return 'OWNER';
  if (/superadmin|root/.test(normalized)) return 'SUPER_ADMIN';
  return 'MANAGER';
}

function sanitizePublicUser(u: StoredAuthRecord) {
  return {
    userId: u.userId,
    fullName: u.fullName,
    role: u.role,
    status: u.status,
    failedAttempts: u.failedAttempts,
    needsReview: u.needsReview,
    lastPinUpdatedAt: u.lastPinUpdatedAt,
    createdAt: u.createdAt,
  };
}

export function extractBearerToken(req: IncomingMessage): string | null {
  const raw = req.headers.authorization;
  const authHeader = Array.isArray(raw) ? raw[0] : raw;
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  return token || null;
}

export function sendJson(res: ServerResponse, statusCode: number, body: unknown): void {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export async function readJsonBody(req: IncomingMessage & { body?: unknown }): Promise<Record<string, any>> {
  if (req.body && typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, any>;
  }
  if (typeof req.body === 'string') {
    try {
      const parsed = JSON.parse(req.body);
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, any>) : {};
    } catch {
      return {};
    }
  }
  if (Buffer.isBuffer(req.body)) {
    try {
      const parsed = JSON.parse(req.body.toString('utf8'));
      return parsed && typeof parsed === 'object' ? (parsed as Record<string, any>) : {};
    } catch {
      return {};
    }
  }

  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    const limit = 1024 * 1024; // 1 MB max for auth payloads
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total <= limit) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
    });
    req.on('end', () => {
      if (chunks.length === 0) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? (parsed as Record<string, any>) : {});
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

async function checkNeedsSuperadminSetup(): Promise<boolean> {
  if (getEnvSuperadminSecret() || hasEnvAdminConfigured()) return false;
  const users = await listAuthUsers();
  return users.length === 0;
}

export async function handleHealthRoute(
  _req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  const storage = await getStorageMode();
  const needsSuperadminSetup = await checkNeedsSuperadminSetup();
  sendJson(res, 200, {
    status: 'ok',
    hasApiKey: Boolean((process.env.GEMINI_API_KEY || '').trim()),
    storageMode: storage.mode,
    needsSuperadminSetup,
    runtime: isVercelRuntime ? 'vercel-serverless' : 'node-server',
    timestamp: new Date().toISOString(),
  });
}

export async function handleAuthRoute(
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
  rawPathname: string
): Promise<boolean> {
  const method = (req.method || 'GET').toUpperCase();
  const pathname = rawPathname.replace(/\/+$/, '') || '/';

  if (method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  // GET /api/auth/status
  if (pathname === '/api/auth/status' && method === 'GET') {
    const storage = await getStorageMode();
    const needsSuperadminSetup = await checkNeedsSuperadminSetup();
    sendJson(res, 200, {
      success: true,
      needsSetup: needsSuperadminSetup,
      needsSuperadminSetup,
      hasEnvAdmin: hasEnvAdminConfigured(),
      devPinMode: isDevPinModeActive(),
      storageMode: storage.mode,
      runtime: isVercelRuntime ? 'vercel-serverless' : 'node-server',
    });
    return true;
  }

  // POST /api/auth/setup (first-run bootstrap when env secret & superadmin account are absent)
  if (pathname === '/api/auth/setup' && method === 'POST') {
    const body = await readJsonBody(req);
    const envSecretSet = Boolean(getEnvSuperadminSecret());
    const existingSuperadmin = await findAuthUser('superadmin');
    const existingUsers = await listAuthUsers();

    if (envSecretSet || hasEnvAdminConfigured() || existingSuperadmin || existingUsers.length > 0) {
      sendJson(res, 403, {
        success: false,
        message: 'Akun Superadmin awal sudah dikonfigurasi. Silakan masuk dengan PIN Anda.',
      });
      return true;
    }

    const rawUserId =
      typeof body.userId === 'string' && body.userId.trim() ? body.userId.trim() : 'superadmin';
    const fullName =
      typeof body.fullName === 'string' && body.fullName.trim()
        ? body.fullName.trim()
        : rawUserId.toLowerCase() === 'superadmin'
        ? 'Superadmin'
        : rawUserId;
    const password =
      typeof body.pin === 'string'
        ? body.pin.trim()
        : typeof body.password === 'string'
        ? body.password.trim()
        : '';
    const requestedRole: ServerUserRole =
      typeof body.role === 'string' &&
      ALLOWED_SERVER_ROLES.has(body.role as ServerUserRole) &&
      PRIVILEGED_ADMIN_ROLES.has(body.role as ServerUserRole)
        ? (body.role as ServerUserRole)
        : 'SUPER_ADMIN';

    if (!isValidUserId(rawUserId)) {
      sendJson(res, 400, {
        success: false,
        message: 'User ID minimal 2 karakter (huruf, angka, titik, garis bawah, @, atau -).',
      });
      return true;
    }
    if (password.length < 4 || password.length > 64) {
      sendJson(res, 400, {
        success: false,
        message: 'PIN minimal 4 karakter.',
      });
      return true;
    }

    const nowIso = new Date().toISOString();
    const { salt, hash } = hashPassword(password);
    const record: StoredAuthRecord = {
      userId: rawUserId,
      fullName,
      role: requestedRole,
      status: 'ACTIVE',
      salt,
      hash,
      failedAttempts: 0,
      needsReview: false,
      lastPinUpdatedAt: nowIso,
      createdAt: nowIso,
    };

    await saveAuthUser(record);
    await appendPinMaintenanceLog(
      'CREATE_ACCOUNT',
      record.userId,
      record.userId,
      `Akun awal (${record.role}) dikonfigurasi melalui setup pertama.`
    );

    const token = await signSessionToken(record.userId, record.role);
    sendJson(res, 201, {
      success: true,
      token,
      user: {
        userId: record.userId,
        fullName: record.fullName,
        role: record.role,
      },
    });
    return true;
  }

  // POST /api/auth/login
  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(req);
    const rawUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const submittedSecret =
      typeof body.pin === 'string'
        ? body.pin.trim()
        : typeof body.password === 'string'
        ? body.password.trim()
        : '';
    const requestedRole: ServerUserRole =
      typeof body.role === 'string' && ALLOWED_SERVER_ROLES.has(body.role as ServerUserRole)
        ? (body.role as ServerUserRole)
        : inferDevRoleFromUserId(rawUserId);
    const requireAdmin = body.requireAdmin === true;

    if (!rawUserId || !submittedSecret) {
      sendJson(res, 400, {
        success: false,
        message: 'User ID dan PIN wajib diisi.',
      });
      return true;
    }
    if (!isValidUserId(rawUserId)) {
      sendJson(res, 400, {
        success: false,
        message: 'User ID minimal 2 karakter (huruf, angka, titik, garis bawah, @, atau -).',
      });
      return true;
    }

    const userKey = rawUserId.toLowerCase();
    const runtimeState = await getRuntimeState();
    const lockedSet = new Set(runtimeState.lockedDevUserIds);

    // 1. Env Admin Account
    const envPassword = (process.env.OMNIFLOW_ADMIN_PASSWORD || '').trim();
    if (envPassword) {
      const envUser = (process.env.OMNIFLOW_ADMIN_USER || 'admin').trim();
      if (constantTimeCompare(userKey, envUser.toLowerCase())) {
        if (lockedSet.has(userKey)) {
          sendJson(res, 423, {
            success: false,
            locked: true,
            message: 'Terlalu banyak percobaan PIN salah. Akun ditandai untuk dicek oleh Manager / Owner.',
          });
          return true;
        }
        if (constantTimeCompare(submittedSecret, envPassword)) {
          if (requireAdmin && !PRIVILEGED_ADMIN_ROLES.has(requestedRole)) {
            sendJson(res, 403, {
              success: false,
              message: 'Akun ini tidak memiliki hak akses Superadmin / Manager.',
            });
            return true;
          }
          delete runtimeState.devFailedAttempts[userKey];
          await saveRuntimeState(runtimeState);
          const token = await signSessionToken(envUser, requestedRole);
          sendJson(res, 200, {
            success: true,
            token,
            user: {
              userId: envUser,
              role: requestedRole,
            },
          });
          return true;
        }
      }
    }

    // 2. Stored Account (Supabase / local file / memory)
    const matchedUser = await findAuthUser(rawUserId);
    if (matchedUser) {
      if (matchedUser.status === 'LOCKED') {
        sendJson(res, 423, {
          success: false,
          locked: true,
          message: 'Akun Anda sedang dinonaktifkan atau terkunci. Hubungi Manager / Owner untuk aktivasi ulang.',
        });
        return true;
      }

      if (!verifyPasswordHash(submittedSecret, matchedUser.salt, matchedUser.hash)) {
        const nextAttempts = (matchedUser.failedAttempts || 0) + 1;
        const shouldLock = nextAttempts >= MAX_FAILED_PIN_ATTEMPTS;
        const updatedUser: StoredAuthRecord = {
          ...matchedUser,
          failedAttempts: nextAttempts,
          needsReview: shouldLock || matchedUser.needsReview,
          status: shouldLock ? 'LOCKED' : matchedUser.status,
        };
        await saveAuthUser(updatedUser);

        if (shouldLock) {
          await appendPinMaintenanceLog(
            'FAILED_LOGIN_ALERT',
            matchedUser.userId,
            'SYSTEM',
            `${MAX_FAILED_PIN_ATTEMPTS}x percobaan PIN gagal berturut-turut. Akun otomatis dikunci untuk dicek Superadmin.`
          );
          sendJson(res, 423, {
            success: false,
            locked: true,
            message: `PIN salah ${MAX_FAILED_PIN_ATTEMPTS}x berturut-turut. Akun dikunci untuk pemeriksaan Manager / Owner.`,
          });
          return true;
        }

        sendJson(res, 401, {
          success: false,
          remainingAttempts: MAX_FAILED_PIN_ATTEMPTS - nextAttempts,
          message: `PIN salah. Sisa percobaan: ${MAX_FAILED_PIN_ATTEMPTS - nextAttempts}x sebelum akun dikunci.`,
        });
        return true;
      }

      if (requireAdmin && !PRIVILEGED_ADMIN_ROLES.has(matchedUser.role)) {
        sendJson(res, 403, {
          success: false,
          message: 'Akun ini tidak memiliki hak akses Superadmin / Manager.',
        });
        return true;
      }

      if (matchedUser.failedAttempts > 0 || matchedUser.needsReview) {
        await saveAuthUser({
          ...matchedUser,
          failedAttempts: 0,
          needsReview: false,
        });
      }

      const token = await signSessionToken(matchedUser.userId, matchedUser.role);
      sendJson(res, 200, {
        success: true,
        token,
        user: {
          userId: matchedUser.userId,
          fullName: matchedUser.fullName,
          role: matchedUser.role,
        },
      });
      return true;
    }

    // 3. Development PIN mode (only when OMNIFLOW_DEV_PIN is set or NODE_ENV !== 'production')
    if (lockedSet.has(userKey)) {
      sendJson(res, 423, {
        success: false,
        locked: true,
        message: 'Terlalu banyak percobaan PIN salah. Hubungi Manager / Owner untuk pemeriksaan.',
      });
      return true;
    }

    const activeDevPin = getActiveDevPin();
    if (activeDevPin && constantTimeCompare(submittedSecret, activeDevPin)) {
      if (requireAdmin && !PRIVILEGED_ADMIN_ROLES.has(requestedRole)) {
        sendJson(res, 403, {
          success: false,
          message: 'Akun ini tidak memiliki hak akses Superadmin / Manager.',
        });
        return true;
      }
      delete runtimeState.devFailedAttempts[userKey];
      await saveRuntimeState(runtimeState);
      const token = await signSessionToken(rawUserId, requestedRole);
      sendJson(res, 200, {
        success: true,
        token,
        user: {
          userId: rawUserId,
          role: requestedRole,
        },
      });
      return true;
    }

    const nextDevAttempts = (runtimeState.devFailedAttempts[userKey] || 0) + 1;
    runtimeState.devFailedAttempts[userKey] = nextDevAttempts;
    if (nextDevAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
      if (!lockedSet.has(userKey)) {
        runtimeState.lockedDevUserIds.push(userKey);
      }
      await saveRuntimeState(runtimeState);
      await appendPinMaintenanceLog(
        'FAILED_LOGIN_ALERT',
        rawUserId,
        'SYSTEM',
        `${MAX_FAILED_PIN_ATTEMPTS}x percobaan PIN salah berturut-turut untuk User ID "${rawUserId}". Ditandai untuk dicek Superadmin.`
      );
      sendJson(res, 423, {
        success: false,
        locked: true,
        message: `PIN salah ${MAX_FAILED_PIN_ATTEMPTS}x berturut-turut. Akun ditandai untuk dicek Manager / Owner.`,
      });
      return true;
    }

    await saveRuntimeState(runtimeState);
    sendJson(res, 401, {
      success: false,
      remainingAttempts: MAX_FAILED_PIN_ATTEMPTS - nextDevAttempts,
      message: `User ID atau PIN salah. Sisa percobaan: ${MAX_FAILED_PIN_ATTEMPTS - nextDevAttempts}x.`,
    });
    return true;
  }

  // POST /api/auth/superadmin-login
  if (pathname === '/api/auth/superadmin-login' && method === 'POST') {
    const body = await readJsonBody(req);
    const submittedPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    if (!submittedPin) {
      sendJson(res, 400, {
        success: false,
        message: 'PIN Superadmin wajib diisi.',
      });
      return true;
    }

    const now = Date.now();
    const runtimeState = await getRuntimeState();
    if (runtimeState.superadminLockedUntil > now) {
      sendJson(res, 423, {
        success: false,
        locked: true,
        message: 'Terlalu banyak percobaan PIN Superadmin salah. Akses dikunci sementara.',
      });
      return true;
    }
    if (runtimeState.superadminLockedUntil > 0 && runtimeState.superadminLockedUntil <= now) {
      runtimeState.superadminLockedUntil = 0;
      runtimeState.superadminFailedAttempts = 0;
      await saveRuntimeState(runtimeState);
    }

    const storedSuperadmin = await findAuthUser('superadmin');
    if (storedSuperadmin && PRIVILEGED_ADMIN_ROLES.has(storedSuperadmin.role)) {
      if (storedSuperadmin.status === 'LOCKED') {
        sendJson(res, 423, {
          success: false,
          locked: true,
          message: 'Akun Superadmin sedang dikunci. Hubungi Manager / Owner untuk aktivasi ulang.',
        });
        return true;
      }

      if (!verifyPasswordHash(submittedPin, storedSuperadmin.salt, storedSuperadmin.hash)) {
        const nextAttempts = (storedSuperadmin.failedAttempts || 0) + 1;
        const shouldLock = nextAttempts >= MAX_FAILED_PIN_ATTEMPTS;
        await saveAuthUser({
          ...storedSuperadmin,
          failedAttempts: nextAttempts,
          needsReview: shouldLock || storedSuperadmin.needsReview,
          status: shouldLock ? 'LOCKED' : storedSuperadmin.status,
        });

        if (shouldLock) {
          runtimeState.superadminFailedAttempts = nextAttempts;
          runtimeState.superadminLockedUntil = now + SUPERADMIN_LOCKOUT_MS;
          await saveRuntimeState(runtimeState);
          await appendPinMaintenanceLog(
            'FAILED_LOGIN_ALERT',
            storedSuperadmin.userId,
            'SYSTEM',
            `${MAX_FAILED_PIN_ATTEMPTS}x percobaan PIN Superadmin salah berturut-turut. Akses otomatis dikunci.`
          );
          sendJson(res, 423, {
            success: false,
            locked: true,
            message: `PIN Superadmin salah ${MAX_FAILED_PIN_ATTEMPTS}x berturut-turut. Akses dikunci untuk pemeriksaan.`,
          });
          return true;
        }

        sendJson(res, 401, {
          success: false,
          remainingAttempts: MAX_FAILED_PIN_ATTEMPTS - nextAttempts,
          message: `PIN Superadmin salah. Sisa percobaan: ${MAX_FAILED_PIN_ATTEMPTS - nextAttempts}x.`,
        });
        return true;
      }

      runtimeState.superadminFailedAttempts = 0;
      runtimeState.superadminLockedUntil = 0;
      await saveRuntimeState(runtimeState);
      if (storedSuperadmin.failedAttempts > 0 || storedSuperadmin.needsReview) {
        await saveAuthUser({
          ...storedSuperadmin,
          failedAttempts: 0,
          needsReview: false,
        });
      }

      const token = await signSessionToken(storedSuperadmin.userId, storedSuperadmin.role);
      sendJson(res, 200, {
        success: true,
        token,
        user: {
          userId: storedSuperadmin.userId,
          fullName: storedSuperadmin.fullName,
          role: storedSuperadmin.role,
        },
      });
      return true;
    }

    const envDigest = getSuperadminDigest();
    if (!envDigest) {
      sendJson(res, 503, {
        success: false,
        needsSetup: true,
        message: 'PIN Superadmin belum dikonfigurasi pada server.',
      });
      return true;
    }

    if (!verifyPasswordHash(submittedPin, envDigest.salt, envDigest.hash)) {
      runtimeState.superadminFailedAttempts += 1;
      if (runtimeState.superadminFailedAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
        runtimeState.superadminLockedUntil = now + SUPERADMIN_LOCKOUT_MS;
        await saveRuntimeState(runtimeState);
        await appendPinMaintenanceLog(
          'FAILED_LOGIN_ALERT',
          'superadmin',
          'SYSTEM',
          `${MAX_FAILED_PIN_ATTEMPTS}x percobaan PIN Superadmin salah berturut-turut. Akses Superadmin dikunci sementara.`
        );
        sendJson(res, 423, {
          success: false,
          locked: true,
          message: `PIN Superadmin salah ${MAX_FAILED_PIN_ATTEMPTS}x berturut-turut. Akses dikunci sementara dan dicatat ke log.`,
        });
        return true;
      }
      await saveRuntimeState(runtimeState);
      sendJson(res, 401, {
        success: false,
        remainingAttempts: MAX_FAILED_PIN_ATTEMPTS - runtimeState.superadminFailedAttempts,
        message: `PIN Superadmin salah. Sisa percobaan: ${MAX_FAILED_PIN_ATTEMPTS - runtimeState.superadminFailedAttempts}x.`,
      });
      return true;
    }

    runtimeState.superadminFailedAttempts = 0;
    runtimeState.superadminLockedUntil = 0;
    await saveRuntimeState(runtimeState);
    const token = await signSessionToken('superadmin', 'SUPER_ADMIN');
    sendJson(res, 200, {
      success: true,
      token,
      user: {
        userId: 'superadmin',
        fullName: 'Superadmin',
        role: 'SUPER_ADMIN',
      },
    });
    return true;
  }

  // POST /api/auth/logout
  if (pathname === '/api/auth/logout' && method === 'POST') {
    const token = extractBearerToken(req);
    if (token) {
      const session = await verifySessionToken(token);
      await revokeToken(token, session?.exp || Date.now() + SESSION_TTL_MS);
    }
    sendJson(res, 200, { success: true });
    return true;
  }

  // GET /api/auth/me
  if (pathname === '/api/auth/me' && method === 'GET') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Sesi tidak valid atau telah berakhir.' });
      return true;
    }
    const [storedUser, storage, avatarUrl] = await Promise.all([
      findAuthUser(session.userId),
      getStorageMode(),
      getUserAvatar(session.userId),
    ]);
    const envPassword = (process.env.OMNIFLOW_ADMIN_PASSWORD || '').trim();
    const envUser = (process.env.OMNIFLOW_ADMIN_USER || 'admin').trim();
    const isEnvManaged =
      !storedUser &&
      Boolean(envPassword) &&
      session.userId.toLowerCase() !== 'superadmin' &&
      constantTimeCompare(session.userId.toLowerCase(), envUser.toLowerCase());
    const isSuperadminSession = session.userId.toLowerCase() === 'superadmin';
    const hasVerifiableFallback =
      isSuperadminSession ? Boolean(getSuperadminDigest()) : Boolean(getActiveDevPin());

    sendJson(res, 200, {
      success: true,
      user: storedUser
        ? {
            ...sanitizePublicUser(storedUser),
            avatarUrl,
            isStoredAccount: true,
            canChangePin: storedUser.status !== 'LOCKED',
            storageMode: storage.mode,
          }
        : {
            userId: session.userId,
            fullName: isSuperadminSession ? 'Superadmin' : session.userId,
            role: session.role,
            status: 'ACTIVE' as const,
            failedAttempts: 0,
            needsReview: false,
            lastPinUpdatedAt: null,
            createdAt: null,
            avatarUrl,
            isStoredAccount: false,
            canChangePin: !isEnvManaged && hasVerifiableFallback,
            storageMode: storage.mode,
          },
    });
    return true;
  }

  // PATCH /api/auth/me/avatar (upload/update self profile photo)
  if (pathname === '/api/auth/me/avatar' && method === 'PATCH') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Sesi tidak valid atau telah berakhir.' });
      return true;
    }

    const body = await readJsonBody(req);
    const validation = validateAvatarDataUrl(body.avatarDataUrl);
    if (!validation.ok) {
      sendJson(res, 400, { success: false, message: validation.message });
      return true;
    }

    const avatarStorageMode = await saveUserAvatar(session.userId, validation.value);
    sendJson(res, 200, {
      success: true,
      avatarUrl: validation.value,
      storageMode: avatarStorageMode,
      message: 'Foto profil berhasil diperbarui.',
    });
    return true;
  }

  // DELETE /api/auth/me/avatar (remove self profile photo)
  if (pathname === '/api/auth/me/avatar' && method === 'DELETE') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Sesi tidak valid atau telah berakhir.' });
      return true;
    }

    const avatarStorageMode = await deleteUserAvatar(session.userId);
    sendJson(res, 200, {
      success: true,
      avatarUrl: null,
      storageMode: avatarStorageMode,
      message: 'Foto profil berhasil dihapus.',
    });
    return true;
  }

  // PATCH /api/auth/me/pin (self-service PIN change)
  if (pathname === '/api/auth/me/pin' && method === 'PATCH') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Sesi tidak valid atau telah berakhir.' });
      return true;
    }

    const body = await readJsonBody(req);
    const currentPin = typeof body.currentPin === 'string' ? body.currentPin.trim() : '';
    const newPin = typeof body.newPin === 'string' ? body.newPin.trim() : '';

    if (!currentPin) {
      sendJson(res, 400, { success: false, message: 'PIN saat ini wajib diisi.' });
      return true;
    }
    if (newPin.length < 4 || newPin.length > 64) {
      sendJson(res, 400, { success: false, message: 'PIN baru minimal 4 karakter.' });
      return true;
    }
    if (currentPin === newPin) {
      sendJson(res, 400, {
        success: false,
        message: 'PIN baru harus berbeda dari PIN saat ini.',
      });
      return true;
    }

    const [storedUser, storage, runtimeState] = await Promise.all([
      findAuthUser(session.userId),
      getStorageMode(),
      getRuntimeState(),
    ]);
    const userKey = session.userId.toLowerCase();
    const nowIso = new Date().toISOString();

    if (storedUser) {
      if (storedUser.status === 'LOCKED') {
        sendJson(res, 423, {
          success: false,
          locked: true,
          message: 'Akun Anda sedang terkunci. Hubungi Manager / Owner.',
        });
        return true;
      }

      if (!verifyPasswordHash(currentPin, storedUser.salt, storedUser.hash)) {
        const nextAttempts = (storedUser.failedAttempts || 0) + 1;
        const shouldLock = nextAttempts >= MAX_FAILED_PIN_ATTEMPTS;
        await saveAuthUser({
          ...storedUser,
          failedAttempts: nextAttempts,
          needsReview: shouldLock || storedUser.needsReview,
          status: shouldLock ? 'LOCKED' : storedUser.status,
        });

        if (shouldLock) {
          await appendPinMaintenanceLog(
            'FAILED_LOGIN_ALERT',
            storedUser.userId,
            'SYSTEM',
            `${MAX_FAILED_PIN_ATTEMPTS}x verifikasi PIN lama gagal saat ganti PIN. Akun dikunci.`
          );
          sendJson(res, 423, {
            success: false,
            locked: true,
            message: `PIN saat ini salah ${MAX_FAILED_PIN_ATTEMPTS}x berturut-turut. Akun otomatis dikunci.`,
          });
          return true;
        }

        const remaining = MAX_FAILED_PIN_ATTEMPTS - nextAttempts;
        sendJson(res, 401, {
          success: false,
          remainingAttempts: remaining,
          message: `PIN saat ini salah. Sisa percobaan: ${remaining}x.`,
        });
        return true;
      }

      const { salt, hash } = hashPassword(newPin);
      const updated: StoredAuthRecord = {
        ...storedUser,
        salt,
        hash,
        failedAttempts: 0,
        needsReview: false,
        lastPinUpdatedAt: nowIso,
      };
      await saveAuthUser(updated);

      delete runtimeState.devFailedAttempts[userKey];
      runtimeState.lockedDevUserIds = runtimeState.lockedDevUserIds.filter((id) => id !== userKey);
      if (userKey === 'superadmin') {
        runtimeState.superadminFailedAttempts = 0;
        runtimeState.superadminLockedUntil = 0;
      }
      await saveRuntimeState(runtimeState);

      await appendPinMaintenanceLog(
        'REVISE_PIN',
        updated.userId,
        session.userId,
        `Pengguna "${updated.userId}" memperbarui PIN secara mandiri melalui Profil Saya.`
      );

      sendJson(res, 200, {
        success: true,
        message: 'PIN berhasil diperbarui dan disimpan dengan aman.',
        user: {
          ...sanitizePublicUser(updated),
          isStoredAccount: true,
          canChangePin: true,
          storageMode: storage.mode,
        },
      });
      return true;
    }

    // Env-managed admin account (not stored in app_auth_users)
    const envPassword = (process.env.OMNIFLOW_ADMIN_PASSWORD || '').trim();
    const envUser = (process.env.OMNIFLOW_ADMIN_USER || 'admin').trim();
    if (
      envPassword &&
      userKey !== 'superadmin' &&
      constantTimeCompare(userKey, envUser.toLowerCase())
    ) {
      sendJson(res, 403, {
        success: false,
        message: 'Akun ini dikelola melalui environment variable server sehingga PIN tidak bisa diubah dari sini.',
      });
      return true;
    }

    // Fallback superadmin session (verified against server superadmin digest)
    if (userKey === 'superadmin') {
      const digest = getSuperadminDigest();
      if (!digest) {
        sendJson(res, 400, {
          success: false,
          message: 'PIN Superadmin belum dikonfigurasi pada server.',
        });
        return true;
      }
      if (!verifyPasswordHash(currentPin, digest.salt, digest.hash)) {
        runtimeState.superadminFailedAttempts = (runtimeState.superadminFailedAttempts || 0) + 1;
        if (runtimeState.superadminFailedAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
          runtimeState.superadminLockedUntil = Date.now() + 15 * 60 * 1000;
          await saveRuntimeState(runtimeState);
          await appendPinMaintenanceLog(
            'FAILED_LOGIN_ALERT',
            'superadmin',
            'SYSTEM',
            `${MAX_FAILED_PIN_ATTEMPTS}x verifikasi PIN lama Superadmin gagal saat ganti PIN.`
          );
          sendJson(res, 423, {
            success: false,
            locked: true,
            message: 'Terlalu banyak percobaan salah. Akses Superadmin dikunci sementara.',
          });
          return true;
        }
        await saveRuntimeState(runtimeState);
        const remaining = MAX_FAILED_PIN_ATTEMPTS - runtimeState.superadminFailedAttempts;
        sendJson(res, 401, {
          success: false,
          remainingAttempts: remaining,
          message: `PIN saat ini salah. Sisa percobaan: ${remaining}x.`,
        });
        return true;
      }

      const { salt, hash } = hashPassword(newPin);
      const created: StoredAuthRecord = {
        userId: 'superadmin',
        fullName: 'Superadmin',
        role: 'SUPER_ADMIN',
        salt,
        hash,
        status: 'ACTIVE',
        failedAttempts: 0,
        needsReview: false,
        createdAt: nowIso,
        lastPinUpdatedAt: nowIso,
      };
      await saveAuthUser(created);
      runtimeState.superadminFailedAttempts = 0;
      runtimeState.superadminLockedUntil = 0;
      await saveRuntimeState(runtimeState);
      await appendPinMaintenanceLog(
        'REVISE_PIN',
        created.userId,
        session.userId,
        'Superadmin memperbarui PIN secara mandiri melalui Profil Saya.'
      );

      sendJson(res, 200, {
        success: true,
        message: 'PIN Superadmin berhasil diperbarui dan disimpan dengan aman.',
        user: {
          ...sanitizePublicUser(created),
          isStoredAccount: true,
          canChangePin: true,
          storageMode: storage.mode,
        },
      });
      return true;
    }

    // Fallback dev account (verified against active dev PIN)
    const activeDevPin = getActiveDevPin();
    if (!activeDevPin) {
      sendJson(res, 400, {
        success: false,
        message: 'Perubahan PIN mandiri tidak tersedia untuk sesi ini.',
      });
      return true;
    }
    if (!constantTimeCompare(currentPin, activeDevPin)) {
      const nextDevAttempts = (runtimeState.devFailedAttempts[userKey] || 0) + 1;
      runtimeState.devFailedAttempts[userKey] = nextDevAttempts;
      if (nextDevAttempts >= MAX_FAILED_PIN_ATTEMPTS) {
        if (!runtimeState.lockedDevUserIds.includes(userKey)) {
          runtimeState.lockedDevUserIds.push(userKey);
        }
        await saveRuntimeState(runtimeState);
        await appendPinMaintenanceLog(
          'FAILED_LOGIN_ALERT',
          session.userId,
          'SYSTEM',
          `${MAX_FAILED_PIN_ATTEMPTS}x verifikasi PIN lama gagal saat ganti PIN untuk "${session.userId}".`
        );
        sendJson(res, 423, {
          success: false,
          locked: true,
          message: 'Terlalu banyak percobaan salah. Akun ditandai untuk dicek Manager / Owner.',
        });
        return true;
      }
      await saveRuntimeState(runtimeState);
      const remaining = MAX_FAILED_PIN_ATTEMPTS - nextDevAttempts;
      sendJson(res, 401, {
        success: false,
        remainingAttempts: remaining,
        message: `PIN saat ini salah. Sisa percobaan: ${remaining}x.`,
      });
      return true;
    }

    const { salt, hash } = hashPassword(newPin);
    const created: StoredAuthRecord = {
      userId: session.userId,
      fullName: session.userId,
      role: session.role,
      salt,
      hash,
      status: 'ACTIVE',
      failedAttempts: 0,
      needsReview: false,
      createdAt: nowIso,
      lastPinUpdatedAt: nowIso,
    };
    await saveAuthUser(created);
    delete runtimeState.devFailedAttempts[userKey];
    runtimeState.lockedDevUserIds = runtimeState.lockedDevUserIds.filter((id) => id !== userKey);
    await saveRuntimeState(runtimeState);
    await appendPinMaintenanceLog(
      'REVISE_PIN',
      created.userId,
      session.userId,
      `Pengguna "${created.userId}" memperbarui PIN secara mandiri melalui Profil Saya.`
    );

    sendJson(res, 200, {
      success: true,
      message: 'PIN berhasil diperbarui dan disimpan dengan aman.',
      user: {
        ...sanitizePublicUser(created),
        isStoredAccount: true,
        canChangePin: true,
        storageMode: storage.mode,
      },
    });
    return true;
  }

  // GET /api/auth/users
  if (pathname === '/api/auth/users' && method === 'GET') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Autentikasi diperlukan.' });
      return true;
    }
    if (!PRIVILEGED_ADMIN_ROLES.has(session.role)) {
      sendJson(res, 403, { success: false, message: 'Akses ditolak.' });
      return true;
    }
    const [users, logs] = await Promise.all([listAuthUsers(), listPinLogs()]);
    sendJson(res, 200, {
      success: true,
      users: users.map(sanitizePublicUser),
      logs,
    });
    return true;
  }

  // POST /api/auth/users
  if (pathname === '/api/auth/users' && method === 'POST') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Autentikasi diperlukan.' });
      return true;
    }
    if (!PRIVILEGED_ADMIN_ROLES.has(session.role)) {
      sendJson(res, 403, { success: false, message: 'Hanya Manager/Owner yang dapat mengelola akun.' });
      return true;
    }

    const body = await readJsonBody(req);
    const rawUserId = typeof body.userId === 'string' ? body.userId.trim() : '';
    const fullName =
      typeof body.fullName === 'string' && body.fullName.trim() ? body.fullName.trim() : rawUserId;
    const rawPin =
      typeof body.pin === 'string'
        ? body.pin.trim()
        : typeof body.password === 'string'
        ? body.password.trim()
        : '';
    const role = typeof body.role === 'string' ? (body.role as ServerUserRole) : 'CASHIER';

    if (!isValidUserId(rawUserId)) {
      sendJson(res, 400, {
        success: false,
        message: 'User ID minimal 2 karakter (huruf, angka, titik, garis bawah, @, atau -).',
      });
      return true;
    }
    if (rawPin.length < 4 || rawPin.length > 64) {
      sendJson(res, 400, {
        success: false,
        message: 'PIN minimal 4 karakter.',
      });
      return true;
    }
    if (!ALLOWED_SERVER_ROLES.has(role)) {
      sendJson(res, 400, {
        success: false,
        message: 'Role tidak valid.',
      });
      return true;
    }
    if (role === 'SUPER_ADMIN' || role === 'DEVELOPER') {
      sendJson(res, 403, {
        success: false,
        message: 'Pembuatan akun dengan role Super Admin hanya diizinkan melalui setup awal.',
      });
      return true;
    }

    const existing = await findAuthUser(rawUserId);
    if (existing && (existing.role === 'SUPER_ADMIN' || existing.role === 'DEVELOPER')) {
      sendJson(res, 403, {
        success: false,
        message: 'Akun Super Admin tidak dapat diubah atau ditimpa melalui pembuatan akun baru.',
      });
      return true;
    }
    const nowIso = new Date().toISOString();
    const { salt, hash } = hashPassword(rawPin);
    const nextRecord: StoredAuthRecord = {
      userId: rawUserId,
      fullName,
      role,
      status: 'ACTIVE',
      salt,
      hash,
      failedAttempts: 0,
      needsReview: false,
      lastPinUpdatedAt: nowIso,
      createdAt: existing ? existing.createdAt : nowIso,
    };

    await saveAuthUser(nextRecord);
    const runtimeState = await getRuntimeState();
    const key = rawUserId.toLowerCase();
    delete runtimeState.devFailedAttempts[key];
    runtimeState.lockedDevUserIds = runtimeState.lockedDevUserIds.filter((id) => id !== key);
    if (key === 'superadmin') {
      runtimeState.superadminFailedAttempts = 0;
      runtimeState.superadminLockedUntil = 0;
    }
    await saveRuntimeState(runtimeState);

    await appendPinMaintenanceLog(
      existing ? 'REVISE_PIN' : 'CREATE_ACCOUNT',
      nextRecord.userId,
      session.userId,
      existing
        ? `Akun ${nextRecord.userId} (${nextRecord.role}) diperbarui & PIN direvisi.`
        : `Akun baru "${nextRecord.fullName}" (${nextRecord.role}) dibuat.`
    );

    const logs = await listPinLogs();
    sendJson(res, 201, {
      success: true,
      user: sanitizePublicUser(nextRecord),
      logs,
    });
    return true;
  }

  // PATCH /api/auth/users/:userId (Edit Nama & Role)
  const editMatch = pathname.match(/^\/api\/auth\/users\/([^/]+)$/);
  if (editMatch && method === 'PATCH') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Autentikasi diperlukan.' });
      return true;
    }
    if (!PRIVILEGED_ADMIN_ROLES.has(session.role)) {
      sendJson(res, 403, { success: false, message: 'Hanya Manager/Owner yang dapat mengubah akun.' });
      return true;
    }

    let targetUserId = '';
    try {
      targetUserId = decodeURIComponent(editMatch[1]).trim();
    } catch {
      sendJson(res, 400, { success: false, message: 'User ID tidak valid.' });
      return true;
    }

    const existing = await findAuthUser(targetUserId);
    if (!existing) {
      sendJson(res, 404, { success: false, message: 'Akun tidak ditemukan.' });
      return true;
    }
    if (existing.role === 'SUPER_ADMIN' || existing.role === 'DEVELOPER') {
      sendJson(res, 403, {
        success: false,
        message: 'Akun Super Admin tidak dapat diubah melalui menu ini.',
      });
      return true;
    }

    const body = await readJsonBody(req);
    const nextFullName =
      typeof body.fullName === 'string' && body.fullName.trim()
        ? body.fullName.trim().slice(0, 120)
        : existing.fullName;
    const nextRole =
      typeof body.role === 'string' ? (body.role.trim().toUpperCase() as ServerUserRole) : existing.role;

    if (!ALLOWED_SERVER_ROLES.has(nextRole)) {
      sendJson(res, 400, { success: false, message: 'Role tidak valid.' });
      return true;
    }
    if (nextRole === 'SUPER_ADMIN' || nextRole === 'DEVELOPER') {
      sendJson(res, 403, {
        success: false,
        message: 'Perubahan role ke Super Admin tidak diizinkan.',
      });
      return true;
    }
    if (
      targetUserId.toLowerCase() === session.userId.toLowerCase() &&
      nextRole !== existing.role
    ) {
      sendJson(res, 400, {
        success: false,
        message: 'Tidak dapat mengubah role akun yang sedang digunakan.',
      });
      return true;
    }

    const updated: StoredAuthRecord = {
      ...existing,
      fullName: nextFullName,
      role: nextRole,
    };

    await saveAuthUser(updated);
    await appendPinMaintenanceLog(
      'REVISE_PIN',
      updated.userId,
      session.userId,
      `Profil akun "${updated.userId}" diperbarui (Nama: "${updated.fullName}", Role: ${existing.role} → ${updated.role}).`
    );

    const logs = await listPinLogs();
    sendJson(res, 200, {
      success: true,
      user: sanitizePublicUser(updated),
      logs,
    });
    return true;
  }

  // PATCH /api/auth/users/:userId/pin
  const pinMatch = pathname.match(/^\/api\/auth\/users\/([^/]+)\/pin$/);
  if (pinMatch && method === 'PATCH') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Autentikasi diperlukan.' });
      return true;
    }
    if (!PRIVILEGED_ADMIN_ROLES.has(session.role)) {
      sendJson(res, 403, { success: false, message: 'Hanya Manager/Owner yang dapat mengubah PIN.' });
      return true;
    }

    let targetUserId = '';
    try {
      targetUserId = decodeURIComponent(pinMatch[1]).trim();
    } catch {
      sendJson(res, 400, { success: false, message: 'User ID tidak valid.' });
      return true;
    }
    const body = await readJsonBody(req);
    const rawPin = typeof body.pin === 'string' ? body.pin.trim() : '';
    const mode: 'RESET_PIN' | 'REVISE_PIN' =
      body.mode === 'RESET_PIN' ? 'RESET_PIN' : 'REVISE_PIN';

    if (!targetUserId || rawPin.length < 4 || rawPin.length > 64) {
      sendJson(res, 400, {
        success: false,
        message: 'PIN baru minimal 4 karakter.',
      });
      return true;
    }

    const existing = await findAuthUser(targetUserId);
    if (!existing) {
      sendJson(res, 404, {
        success: false,
        message: 'Akun tidak ditemukan.',
      });
      return true;
    }

    const nowIso = new Date().toISOString();
    const { salt, hash } = hashPassword(rawPin);
    const updated: StoredAuthRecord = {
      ...existing,
      salt,
      hash,
      status: mode === 'RESET_PIN' ? 'ACTIVE' : existing.status,
      failedAttempts: 0,
      needsReview: false,
      lastPinUpdatedAt: nowIso,
    };

    await saveAuthUser(updated);
    const runtimeState = await getRuntimeState();
    const key = targetUserId.toLowerCase();
    delete runtimeState.devFailedAttempts[key];
    runtimeState.lockedDevUserIds = runtimeState.lockedDevUserIds.filter((id) => id !== key);
    if (key === 'superadmin') {
      runtimeState.superadminFailedAttempts = 0;
      runtimeState.superadminLockedUntil = 0;
    }
    await saveRuntimeState(runtimeState);

    await appendPinMaintenanceLog(
      mode,
      updated.userId,
      session.userId,
      mode === 'RESET_PIN'
        ? `PIN akun "${updated.userId}" direset dan percobaan gagal dibersihkan.`
        : `PIN akun "${updated.userId}" direvisi secara manual.`
    );

    const logs = await listPinLogs();
    sendJson(res, 200, {
      success: true,
      user: sanitizePublicUser(updated),
      logs,
    });
    return true;
  }

  // PATCH /api/auth/users/:userId/status
  const statusMatch = pathname.match(/^\/api\/auth\/users\/([^/]+)\/status$/);
  if (statusMatch && method === 'PATCH') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Autentikasi diperlukan.' });
      return true;
    }
    if (!PRIVILEGED_ADMIN_ROLES.has(session.role)) {
      sendJson(res, 403, {
        success: false,
        message: 'Hanya Manager/Owner yang dapat mengubah status akun.',
      });
      return true;
    }

    let targetUserId = '';
    try {
      targetUserId = decodeURIComponent(statusMatch[1]).trim();
    } catch {
      sendJson(res, 400, { success: false, message: 'User ID tidak valid.' });
      return true;
    }
    const body = await readJsonBody(req);
    const nextStatus: 'ACTIVE' | 'LOCKED' = body.status === 'LOCKED' ? 'LOCKED' : 'ACTIVE';

    if (nextStatus === 'LOCKED' && targetUserId.toLowerCase() === session.userId.toLowerCase()) {
      sendJson(res, 400, {
        success: false,
        message: 'Tidak dapat mengunci akun yang sedang digunakan.',
      });
      return true;
    }

    const existing = await findAuthUser(targetUserId);
    if (!existing) {
      sendJson(res, 404, {
        success: false,
        message: 'Akun tidak ditemukan.',
      });
      return true;
    }

    const updated: StoredAuthRecord = {
      ...existing,
      status: nextStatus,
      failedAttempts: nextStatus === 'ACTIVE' ? 0 : existing.failedAttempts,
      needsReview: nextStatus === 'ACTIVE' ? false : existing.needsReview,
    };

    await saveAuthUser(updated);
    if (nextStatus === 'ACTIVE') {
      const runtimeState = await getRuntimeState();
      const key = targetUserId.toLowerCase();
      delete runtimeState.devFailedAttempts[key];
      runtimeState.lockedDevUserIds = runtimeState.lockedDevUserIds.filter((id) => id !== key);
      if (key === 'superadmin') {
        runtimeState.superadminFailedAttempts = 0;
        runtimeState.superadminLockedUntil = 0;
      }
      await saveRuntimeState(runtimeState);
    }

    await appendPinMaintenanceLog(
      nextStatus === 'LOCKED' ? 'LOCK_ACCOUNT' : 'UNLOCK_ACCOUNT',
      updated.userId,
      session.userId,
      nextStatus === 'LOCKED'
        ? `Akun "${updated.userId}" dinonaktifkan / dikunci oleh ${session.userId}.`
        : `Akun "${updated.userId}" diaktifkan kembali oleh ${session.userId}.`
    );

    const logs = await listPinLogs();
    sendJson(res, 200, {
      success: true,
      user: sanitizePublicUser(updated),
      logs,
    });
    return true;
  }

  // DELETE /api/auth/users/:userId
  const deleteMatch = pathname.match(/^\/api\/auth\/users\/([^/]+)$/);
  if (deleteMatch && method === 'DELETE') {
    const token = extractBearerToken(req);
    const session = token ? await verifySessionToken(token) : null;
    if (!session) {
      sendJson(res, 401, { success: false, message: 'Autentikasi diperlukan.' });
      return true;
    }
    if (!PRIVILEGED_ADMIN_ROLES.has(session.role)) {
      sendJson(res, 403, { success: false, message: 'Akses ditolak.' });
      return true;
    }

    let targetUserId = '';
    try {
      targetUserId = decodeURIComponent(deleteMatch[1]).trim();
    } catch {
      sendJson(res, 400, { success: false, message: 'User ID tidak valid.' });
      return true;
    }
    if (!targetUserId || targetUserId.toLowerCase() === session.userId.toLowerCase()) {
      sendJson(res, 400, {
        success: false,
        message: 'Tidak dapat menghapus akun yang sedang aktif.',
      });
      return true;
    }

    await deleteAuthUser(targetUserId);
    const runtimeState = await getRuntimeState();
    const key = targetUserId.toLowerCase();
    delete runtimeState.devFailedAttempts[key];
    runtimeState.lockedDevUserIds = runtimeState.lockedDevUserIds.filter((id) => id !== key);
    await saveRuntimeState(runtimeState);

    await appendPinMaintenanceLog(
      'DELETE_ACCOUNT',
      targetUserId,
      session.userId,
      `Akun "${targetUserId}" dihapus dari daftar akses.`
    );

    const logs = await listPinLogs();
    sendJson(res, 200, { success: true, logs });
    return true;
  }

  return false;
}

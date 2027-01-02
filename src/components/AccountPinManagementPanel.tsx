import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  History,
  KeyRound,
  Lock,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Unlock,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import { UserRole } from '../utils/rbac';

export interface ManagedAccountRecord {
  userId: string;
  fullName: string;
  role: UserRole;
  status: 'ACTIVE' | 'LOCKED';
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

interface AccountPinManagementPanelProps {
  authToken: string;
  loggedInUserId?: string;
  onShowToast?: (message: string, type?: 'success' | 'warning') => void;
}

const ROLE_OPTIONS: { value: UserRole; label: string }[] = [
  { value: 'MANAGER', label: 'Manager / Owner' },
  { value: 'KANVASER', label: 'Sales & Kanvaser' },
  { value: 'GUDANG', label: 'Kepala Gudang' },
  { value: 'CASHIER', label: 'Admin Sales' },
  { value: 'FINANCE', label: 'Finance & AR' },
  { value: 'HRD', label: 'Staf HRD' },
];

function getRoleLabel(role: UserRole): string {
  const matched = ROLE_OPTIONS.find((item) => item.value === role);
  if (matched) return matched.label;
  if (role === 'OWNER') return 'Owner';
  if (role === 'KANVASER') return 'Sales & Kanvaser';
  if (role === 'SUPER_ADMIN') return 'Super Admin';
  if (role === 'DEVELOPER') return 'Developer';
  return role;
}

function formatDateTimeId(isoString?: string): string {
  if (!isoString) return '-';
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) return '-';
  return parsed.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function generateSecureRandomPin(length = 6): string {
  const bytes = new Uint32Array(length);
  window.crypto.getRandomValues(bytes);
  let pin = '';
  for (let i = 0; i < length; i += 1) {
    // Keep first digit 1-9 so PIN is clean and readable
    const digit = i === 0 ? (bytes[i] % 9) + 1 : bytes[i] % 10;
    pin += String(digit);
  }
  return pin;
}

function getActionMeta(action: PinMaintenanceAction): { label: string; className: string } {
  switch (action) {
    case 'CREATE_ACCOUNT':
      return {
        label: 'Buat Akun',
        className:
          'bg-blue-500/15 text-blue-300 border-blue-500/30 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:text-blue-700 [body.light-theme_&]:border-blue-200',
      };
    case 'REVISE_PIN':
      return {
        label: 'Revisi PIN',
        className:
          'bg-cyan-500/15 text-cyan-300 border-cyan-500/30 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-700 [body.light-theme_&]:border-cyan-200',
      };
    case 'RESET_PIN':
      return {
        label: 'Reset PIN',
        className:
          'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:border-emerald-200',
      };
    case 'LOCK_ACCOUNT':
      return {
        label: 'Kunci Akun',
        className:
          'bg-amber-500/15 text-amber-300 border-amber-500/30 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-700 [body.light-theme_&]:border-amber-200',
      };
    case 'UNLOCK_ACCOUNT':
      return {
        label: 'Aktifkan Akun',
        className:
          'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-700 [body.light-theme_&]:border-emerald-200',
      };
    case 'DELETE_ACCOUNT':
      return {
        label: 'Hapus Akun',
        className:
          'bg-rose-500/15 text-rose-300 border-rose-500/30 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-700 [body.light-theme_&]:border-rose-200',
      };
    case 'FAILED_LOGIN_ALERT':
      return {
        label: 'Peringatan Gagal PIN',
        className:
          'bg-rose-500/20 text-rose-300 border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-700 [body.light-theme_&]:border-rose-300',
      };
    default:
      return {
        label: action,
        className:
          'bg-slate-700/40 text-slate-300 border-slate-600 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:border-slate-300',
      };
  }
}

export const AccountPinManagementPanel: React.FC<AccountPinManagementPanelProps> = ({
  authToken,
  loggedInUserId,
  onShowToast,
}) => {
  const [users, setUsers] = useState<ManagedAccountRecord[]>([]);
  const [logs, setLogs] = useState<PinMaintenanceLogEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Create Account & PIN Modal State
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [createUserId, setCreateUserId] = useState('');
  const [createFullName, setCreateFullName] = useState('');
  const [createRole, setCreateRole] = useState<UserRole>('CASHIER');
  const [createPin, setCreatePin] = useState('');
  const [showCreatePin, setShowCreatePin] = useState(true);
  const [createModalError, setCreateModalError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [copiedCreatePin, setCopiedCreatePin] = useState(false);

  // Reset / Revise PIN Modal State
  const [pinTargetUser, setPinTargetUser] = useState<ManagedAccountRecord | null>(null);
  const [pinMode, setPinMode] = useState<'RESET_PIN' | 'REVISE_PIN'>('RESET_PIN');
  const [newPinValue, setNewPinValue] = useState('');
  const [showNewPin, setShowNewPin] = useState(true);
  const [pinModalError, setPinModalError] = useState<string | null>(null);
  const [isUpdatingPin, setIsUpdatingPin] = useState(false);
  const [copiedResetPin, setCopiedResetPin] = useState(false);

  // Edit Account & Role Modal State
  const [editTargetUser, setEditTargetUser] = useState<ManagedAccountRecord | null>(null);
  const [editFullName, setEditFullName] = useState('');
  const [editRole, setEditRole] = useState<UserRole>('CASHIER');
  const [editModalError, setEditModalError] = useState<string | null>(null);
  const [isUpdatingAccount, setIsUpdatingAccount] = useState(false);

  // Delete Confirmation Modal State
  const [deleteTargetUser, setDeleteTargetUser] = useState<ManagedAccountRecord | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  const fetchAccountData = useCallback(async () => {
    if (!authToken) return;
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const response = await fetch('/api/auth/users', {
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setErrorMessage(data?.message || 'Gagal memuat daftar akun & log PIN.');
        return;
      }
      setUsers(Array.isArray(data.users) ? data.users : []);
      setLogs(Array.isArray(data.logs) ? data.logs : []);
    } catch {
      setErrorMessage('Tidak dapat terhubung ke server autentikasi.');
    } finally {
      setIsLoading(false);
    }
  }, [authToken]);

  useEffect(() => {
    fetchAccountData();
  }, [fetchAccountData]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.userId.toLowerCase().includes(q) ||
        u.fullName.toLowerCase().includes(q) ||
        getRoleLabel(u.role).toLowerCase().includes(q)
    );
  }, [users, searchQuery]);

  const stats = useMemo(() => {
    const total = users.length;
    const active = users.filter((u) => u.status === 'ACTIVE').length;
    const lockedOrReview = users.filter((u) => u.status === 'LOCKED' || u.needsReview).length;
    return { total, active, lockedOrReview };
  }, [users]);

  const openCreateModal = () => {
    setCreateUserId('');
    setCreateFullName('');
    setCreateRole('CASHIER');
    setCreatePin('');
    setShowCreatePin(true);
    setCreateModalError(null);
    setCopiedCreatePin(false);
    setIsCreateModalOpen(true);
  };

  const openEditModal = (user: ManagedAccountRecord) => {
    setEditTargetUser(user);
    setEditFullName(user.fullName);
    setEditRole(user.role);
    setEditModalError(null);
  };

  const openResetPinModal = (user: ManagedAccountRecord) => {
    setPinTargetUser(user);
    setPinMode(user.status === 'LOCKED' || user.needsReview ? 'RESET_PIN' : 'REVISE_PIN');
    setNewPinValue('');
    setShowNewPin(true);
    setPinModalError(null);
    setCopiedResetPin(false);
  };

  const handleCopyText = async (value: string, which: 'create' | 'reset') => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      if (which === 'create') {
        setCopiedCreatePin(true);
        setTimeout(() => setCopiedCreatePin(false), 1800);
      } else {
        setCopiedResetPin(true);
        setTimeout(() => setCopiedResetPin(false), 1800);
      }
    } catch {
      onShowToast?.('Gagal menyalin PIN ke clipboard.', 'warning');
    }
  };

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateModalError(null);

    const trimmedUserId = createUserId.trim();
    const trimmedFullName = createFullName.trim() || trimmedUserId;
    const trimmedPin = createPin.trim();

    if (trimmedUserId.length < 2) {
      setCreateModalError('User ID minimal 2 karakter (tanpa spasi).');
      return;
    }
    if (trimmedPin.length < 4 || trimmedPin.length > 64) {
      setCreateModalError('PIN minimal 4 karakter.');
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch('/api/auth/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          userId: trimmedUserId,
          fullName: trimmedFullName,
          role: createRole,
          pin: trimmedPin,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setCreateModalError(data?.message || 'Gagal menyimpan akun & PIN.');
        return;
      }
      setIsCreateModalOpen(false);
      await fetchAccountData();
      onShowToast?.(`✓ Akun "${trimmedUserId}" berhasil disimpan & PIN aktif.`);
    } catch {
      setCreateModalError('Terjadi kesalahan jaringan saat membuat akun.');
    } finally {
      setIsCreating(false);
    }
  };

  const handleUpdateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTargetUser) return;
    setEditModalError(null);

    const trimmedFullName = editFullName.trim();
    if (!trimmedFullName) {
      setEditModalError('Nama lengkap wajib diisi.');
      return;
    }

    setIsUpdatingAccount(true);
    try {
      const response = await fetch(
        `/api/auth/users/${encodeURIComponent(editTargetUser.userId)}`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            fullName: trimmedFullName,
            role: editRole,
          }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setEditModalError(data?.message || 'Gagal memperbarui akun.');
        return;
      }
      const targetId = editTargetUser.userId;
      setEditTargetUser(null);
      await fetchAccountData();
      onShowToast?.(`✓ Akun "${targetId}" berhasil diperbarui (${getRoleLabel(editRole)}).`);
    } catch {
      setEditModalError('Terjadi kesalahan jaringan saat memperbarui akun.');
    } finally {
      setIsUpdatingAccount(false);
    }
  };

  const handleUpdatePin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinTargetUser) return;
    setPinModalError(null);

    const trimmedPin = newPinValue.trim();
    if (trimmedPin.length < 4 || trimmedPin.length > 64) {
      setPinModalError('PIN baru minimal 4 karakter.');
      return;
    }

    setIsUpdatingPin(true);
    try {
      const response = await fetch(
        `/api/auth/users/${encodeURIComponent(pinTargetUser.userId)}/pin`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            pin: trimmedPin,
            mode: pinMode,
          }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        setPinModalError(data?.message || 'Gagal memperbarui PIN.');
        return;
      }
      const targetId = pinTargetUser.userId;
      setPinTargetUser(null);
      await fetchAccountData();
      onShowToast?.(
        pinMode === 'RESET_PIN'
          ? `✓ PIN "${targetId}" direset & akun diaktifkan kembali.`
          : `✓ PIN "${targetId}" berhasil direvisi.`
      );
    } catch {
      setPinModalError('Terjadi kesalahan jaringan saat memperbarui PIN.');
    } finally {
      setIsUpdatingPin(false);
    }
  };

  const handleToggleAccountStatus = async (user: ManagedAccountRecord) => {
    const nextStatus = user.status === 'ACTIVE' ? 'LOCKED' : 'ACTIVE';
    setBusyUserId(user.userId);
    try {
      const response = await fetch(
        `/api/auth/users/${encodeURIComponent(user.userId)}/status`,
        {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ status: nextStatus }),
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        onShowToast?.(data?.message || 'Gagal mengubah status akun.', 'warning');
        return;
      }
      await fetchAccountData();
      onShowToast?.(
        nextStatus === 'LOCKED'
          ? `Akun "${user.userId}" dikunci.`
          : `✓ Akun "${user.userId}" diaktifkan kembali.`
      );
    } catch {
      onShowToast?.('Gagal menghubungi server untuk mengubah status.', 'warning');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleConfirmDeleteAccount = async () => {
    if (!deleteTargetUser) return;
    setIsDeleting(true);
    try {
      const response = await fetch(
        `/api/auth/users/${encodeURIComponent(deleteTargetUser.userId)}`,
        {
          method: 'DELETE',
          headers: {
            Authorization: `Bearer ${authToken}`,
          },
        }
      );
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data?.success) {
        onShowToast?.(data?.message || 'Gagal menghapus akun.', 'warning');
        return;
      }
      const deletedId = deleteTargetUser.userId;
      setDeleteTargetUser(null);
      await fetchAccountData();
      onShowToast?.(`Akun "${deletedId}" berhasil dihapus.`);
    } catch {
      onShowToast?.('Gagal menghubungi server saat menghapus akun.', 'warning');
    } finally {
      setIsDeleting(false);
    }
  };

  const isSelfUser = (targetId: string) =>
    Boolean(loggedInUserId && targetId.toLowerCase() === loggedInUserId.toLowerCase());

  return (
    <div className="space-y-3 pb-3">
      {/* Top Action & Summary Strip */}
      <div className="glass-panel p-3.5 rounded-2xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-md space-y-3">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-blue-400 [body.light-theme_&]:text-blue-600" />
              <span>Manajemen Akun & Maintenance PIN Karyawan</span>
            </h2>
            <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
              Buat akun baru, reset atau revisi PIN staf, kunci akses sementara, dan pantau log percobaan login gagal.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={fetchAccountData}
              disabled={isLoading}
              className="px-3 py-2 rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 [body.light-theme_&]:hover:bg-slate-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer transition active:scale-95 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              <span>Segarkan</span>
            </button>

            <button
              type="button"
              onClick={openCreateModal}
              className="px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white force-text-white text-xs font-black shadow-md shadow-blue-600/20 flex items-center gap-1.5 cursor-pointer transition active:scale-95"
            >
              <Plus className="w-4 h-4" />
              <span>Buat Akun & PIN</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics & Search */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center pt-1 border-t border-slate-800/80 [body.light-theme_&]:border-slate-200">
          <div className="md:col-span-7 grid grid-cols-3 gap-2">
            <div className="rounded-xl px-3 py-2 bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500">
                Total Akun
              </div>
              <div className="text-base font-black text-white [body.light-theme_&]:text-slate-900 tabular-nums">
                {stats.total}
              </div>
            </div>
            <div className="rounded-xl px-3 py-2 bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 [body.light-theme_&]:text-emerald-700">
                Aktif
              </div>
              <div className="text-base font-black text-emerald-400 [body.light-theme_&]:text-emerald-700 tabular-nums">
                {stats.active}
              </div>
            </div>
            <div className="rounded-xl px-3 py-2 bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-400 [body.light-theme_&]:text-rose-700">
                Terkunci / Cek
              </div>
              <div className="text-base font-black text-rose-400 [body.light-theme_&]:text-rose-700 tabular-nums">
                {stats.lockedOrReview}
              </div>
            </div>
          </div>

          <div className="md:col-span-5 relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari User ID, nama, atau role..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
            />
          </div>
        </div>

        {errorMessage && (
          <div className="rounded-xl px-3 py-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700 text-xs font-semibold flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </div>

      {/* Account Table */}
      <div className="glass-panel rounded-2xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-md overflow-hidden">
        <div className="overflow-x-auto custom-scrollbar">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950/90 border-b border-slate-800 text-[10.5px] uppercase tracking-wider text-slate-400 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 [body.light-theme_&]:text-slate-600">
                <th className="py-2.5 px-3.5 font-black">User ID</th>
                <th className="py-2.5 px-3.5 font-black">Nama Lengkap</th>
                <th className="py-2.5 px-3.5 font-black">Role</th>
                <th className="py-2.5 px-3.5 font-black">Status Akun</th>
                <th className="py-2.5 px-3.5 font-black">Update PIN Terakhir</th>
                <th className="py-2.5 px-3.5 font-black text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 [body.light-theme_&]:divide-slate-200">
              {filteredUsers.length === 0 ? (
                <tr>
                  <td
                    colSpan={6}
                    className="py-8 px-4 text-center text-slate-400 [body.light-theme_&]:text-slate-600"
                  >
                    {isLoading
                      ? 'Memuat daftar akun terdaftar...'
                      : searchQuery
                      ? 'Tidak ada akun yang cocok dengan pencarian.'
                      : 'Belum ada akun terdaftar di server. Klik "+ Buat Akun & PIN" untuk mendaftarkan staf.'}
                  </td>
                </tr>
              ) : (
                filteredUsers.map((user) => {
                  const self = isSelfUser(user.userId);
                  const isBusy = busyUserId === user.userId;
                  return (
                    <tr
                      key={user.userId}
                      className="hover:bg-slate-900/60 [body.light-theme_&]:hover:bg-slate-50 transition-colors"
                    >
                      <td className="py-2.5 px-3.5 font-mono font-bold text-white [body.light-theme_&]:text-slate-900 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span>{user.userId}</span>
                          {self && (
                            <span className="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:text-blue-700 text-[9.5px] font-sans font-bold">
                              Anda
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 font-semibold text-slate-200 [body.light-theme_&]:text-slate-800">
                        {user.fullName}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-lg border border-slate-700 bg-slate-900 text-slate-200 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 text-[11px] font-bold">
                          {getRoleLabel(user.role)}
                        </span>
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {user.status === 'ACTIVE' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-200 [body.light-theme_&]:text-emerald-700 text-[11px] font-bold">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Aktif</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700 text-[11px] font-bold">
                              <Lock className="w-3 h-3" />
                              <span>Terkunci</span>
                            </span>
                          )}
                          {(user.needsReview || user.failedAttempts > 0) && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-500/15 border border-amber-500/30 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-200 [body.light-theme_&]:text-amber-800 text-[10px] font-bold tabular-nums">
                              <ShieldAlert className="w-3 h-3" />
                              <span>
                                {user.needsReview
                                  ? 'Perlu Cek'
                                  : `${user.failedAttempts}x gagal`}
                              </span>
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3.5 text-slate-400 [body.light-theme_&]:text-slate-600 tabular-nums whitespace-nowrap">
                        {formatDateTimeId(user.lastPinUpdatedAt)}
                      </td>
                      <td className="py-2.5 px-3.5 whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            disabled={
                              user.role === 'SUPER_ADMIN' ||
                              user.role === 'DEVELOPER' ||
                              isBusy
                            }
                            onClick={() => openEditModal(user)}
                            title={
                              user.role === 'SUPER_ADMIN' || user.role === 'DEVELOPER'
                                ? 'Akun Super Admin tidak dapat diubah di sini'
                                : 'Edit nama & role akun'
                            }
                            className="px-2.5 py-1.5 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:border-blue-200 [body.light-theme_&]:text-blue-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            <Pencil className="w-3 h-3" />
                            <span>Edit</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openResetPinModal(user)}
                            className="px-2.5 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/40 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:border-cyan-200 [body.light-theme_&]:text-cyan-700 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer transition active:scale-95"
                          >
                            <KeyRound className="w-3 h-3" />
                            <span>Reset / Revisi PIN</span>
                          </button>

                          <button
                            type="button"
                            disabled={self || isBusy}
                            onClick={() => handleToggleAccountStatus(user)}
                            title={
                              self
                                ? 'Tidak dapat mengunci akun yang sedang aktif digunakan'
                                : user.status === 'ACTIVE'
                                ? 'Kunci akun sementara'
                                : 'Aktifkan kembali akun'
                            }
                            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold inline-flex items-center gap-1 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                              user.status === 'ACTIVE'
                                ? 'bg-amber-600/20 hover:bg-amber-600/30 border-amber-500/40 text-amber-300 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-200 [body.light-theme_&]:text-amber-700'
                                : 'bg-emerald-600/20 hover:bg-emerald-600/30 border-emerald-500/40 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-200 [body.light-theme_&]:text-emerald-700'
                            }`}
                          >
                            {user.status === 'ACTIVE' ? (
                              <>
                                <Lock className="w-3 h-3" />
                                <span>Kunci</span>
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3" />
                                <span>Aktifkan</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            disabled={self || isBusy}
                            onClick={() => setDeleteTargetUser(user)}
                            title={self ? 'Akun aktif tidak dapat dihapus' : 'Hapus akun'}
                            className="p-1.5 rounded-lg bg-rose-600/15 hover:bg-rose-600/30 border border-rose-500/30 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition active:scale-95"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Log Maintenance PIN */}
      <div className="glass-panel rounded-2xl border border-slate-800 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-md overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
            <h3 className="text-xs sm:text-sm font-black text-white [body.light-theme_&]:text-slate-900">
              Log Maintenance PIN
            </h3>
          </div>
          <span className="text-[10.5px] font-semibold text-slate-400 [body.light-theme_&]:text-slate-600">
            PIN tidak pernah disimpan dalam bentuk teks terbuka di log
          </span>
        </div>

        <div className="max-h-60 overflow-y-auto custom-scrollbar divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 text-xs">
          {logs.length === 0 ? (
            <div className="py-6 px-4 text-center text-slate-400 [body.light-theme_&]:text-slate-600">
              Belum ada aktivitas maintenance PIN atau peringatan percobaan login gagal.
            </div>
          ) : (
            logs.map((entry) => {
              const meta = getActionMeta(entry.action);
              return (
                <div
                  key={entry.id}
                  className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-slate-900/40 [body.light-theme_&]:hover:bg-slate-50"
                >
                  <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                    <span
                      className={`px-2 py-0.5 rounded-lg border text-[10.5px] font-bold shrink-0 ${meta.className}`}
                    >
                      {meta.label}
                    </span>
                    <div className="min-w-0">
                      <div className="text-slate-200 [body.light-theme_&]:text-slate-800 font-medium break-words">
                        {entry.detail}
                      </div>
                      <div className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-500 mt-0.5">
                        Target: <span className="font-mono font-bold">{entry.targetUserId}</span> • Oleh:{' '}
                        <span className="font-mono font-bold">{entry.actorUserId}</span>
                      </div>
                    </div>
                  </div>
                  <div className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-500 tabular-nums shrink-0">
                    {formatDateTimeId(entry.timestamp)}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal 1: Buat Akun & PIN */}
      {isCreateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-md max-h-[88vh] flex flex-col rounded-2xl overflow-hidden my-auto bg-slate-900 border border-slate-700 shadow-2xl [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserPlus className="w-4 h-4 text-blue-400 [body.light-theme_&]:text-blue-600" />
                <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                  Buat Akun & PIN Baru
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateAccount} className="flex flex-col min-h-0 flex-1">
              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs custom-scrollbar">
                {createModalError && (
                  <div className="rounded-xl px-3 py-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700 font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{createModalError}</span>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    User ID
                  </label>
                  <input
                    type="text"
                    required
                    value={createUserId}
                    onChange={(e) => setCreateUserId(e.target.value)}
                    placeholder="mis. kasir01 atau budi.sales"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={createFullName}
                    onChange={(e) => setCreateFullName(e.target.value)}
                    placeholder="Nama lengkap karyawan"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    Role Akses
                  </label>
                  <select
                    value={createRole}
                    onChange={(e) => setCreateRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                      PIN Login
                    </label>
                    <button
                      type="button"
                      onClick={() => setCreatePin(generateSecureRandomPin(6))}
                      className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:border-blue-200 [body.light-theme_&]:text-blue-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Generate PIN Acak</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showCreatePin ? 'text' : 'password'}
                        inputMode="numeric"
                        required
                        value={createPin}
                        onChange={(e) => setCreatePin(e.target.value)}
                        placeholder="Minimal 4 digit/karakter"
                        className="w-full px-3 pr-9 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCreatePin((p) => !p)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
                      >
                        {showCreatePin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!createPin}
                      onClick={() => handleCopyText(createPin, 'create')}
                      title="Salin PIN"
                      className="px-2.5 py-2 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      {copiedCreatePin ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="shrink-0 px-5 py-3.5 border-t border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-100 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white force-text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {isCreating ? 'Menyimpan...' : 'Simpan Akun & PIN'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 2: Reset / Revisi PIN */}
      {pinTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-md max-h-[88vh] flex flex-col rounded-2xl overflow-hidden my-auto bg-slate-900 border border-slate-700 shadow-2xl [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
                <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                  Reset / Revisi PIN Karyawan
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPinTargetUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdatePin} className="flex flex-col min-h-0 flex-1">
              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs custom-scrollbar">
                <div className="rounded-xl p-3 bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <div className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">
                    {pinTargetUser.userId}
                  </div>
                  <div className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 mt-0.5">
                    {pinTargetUser.fullName} • {getRoleLabel(pinTargetUser.role)}
                  </div>
                </div>

                {pinModalError && (
                  <div className="rounded-xl px-3 py-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700 font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{pinModalError}</span>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    Jenis Tindakan
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPinMode('REVISE_PIN')}
                      className={`py-2 px-3 rounded-xl border font-bold text-[11px] cursor-pointer transition ${
                        pinMode === 'REVISE_PIN'
                          ? 'bg-cyan-600/20 border-cyan-500 text-cyan-300 [body.light-theme_&]:bg-cyan-50 [body.light-theme_&]:text-cyan-800'
                          : 'bg-slate-950 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-600'
                      }`}
                    >
                      Revisi PIN Manual
                    </button>
                    <button
                      type="button"
                      onClick={() => setPinMode('RESET_PIN')}
                      className={`py-2 px-3 rounded-xl border font-bold text-[11px] cursor-pointer transition ${
                        pinMode === 'RESET_PIN'
                          ? 'bg-emerald-600/20 border-emerald-500 text-emerald-300 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800'
                          : 'bg-slate-950 border-slate-800 text-slate-400 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-600'
                      }`}
                    >
                      Reset & Aktifkan Ulang
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                      PIN Baru
                    </label>
                    <button
                      type="button"
                      onClick={() => setNewPinValue(generateSecureRandomPin(6))}
                      className="px-2.5 py-1 rounded-lg bg-blue-600/20 hover:bg-blue-600/30 border border-blue-500/40 text-blue-300 [body.light-theme_&]:bg-blue-50 [body.light-theme_&]:border-blue-200 [body.light-theme_&]:text-blue-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer transition"
                    >
                      <Wand2 className="w-3 h-3" />
                      <span>Generate PIN Acak</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="relative flex-1">
                      <input
                        type={showNewPin ? 'text' : 'password'}
                        inputMode="numeric"
                        required
                        value={newPinValue}
                        onChange={(e) => setNewPinValue(e.target.value)}
                        placeholder="Masukkan PIN baru (min 4 karakter)"
                        className="w-full px-3 pr-9 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-mono [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPin((p) => !p)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
                      >
                        {showNewPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={!newPinValue}
                      onClick={() => handleCopyText(newPinValue, 'reset')}
                      title="Salin PIN"
                      className="px-2.5 py-2 rounded-xl border border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 disabled:opacity-40 cursor-pointer"
                    >
                      {copiedResetPin ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="shrink-0 px-5 py-3.5 border-t border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPinTargetUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-100 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingPin}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white force-text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {isUpdatingPin ? 'Memperbarui...' : 'Terapkan PIN Baru'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal 3: Konfirmasi Hapus Akun */}
      {deleteTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-sm max-h-[88vh] flex flex-col rounded-2xl overflow-hidden my-auto bg-slate-900 border border-slate-700 shadow-2xl [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-400 [body.light-theme_&]:text-rose-600" />
                <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                  Hapus Akun?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-5 text-xs text-slate-300 [body.light-theme_&]:text-slate-700 space-y-2">
              <p>
                Akun <span className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900">{deleteTargetUser.userId}</span> ({deleteTargetUser.fullName}) akan dihapus permanen dan tidak bisa login dengan PIN lamanya.
              </p>
            </div>
            <div className="shrink-0 px-5 py-3.5 border-t border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTargetUser(null)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-100 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDeleteAccount}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white force-text-white text-xs font-black disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal 4: Edit Akun & Role */}
      {editTargetUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/70 backdrop-blur-sm overflow-y-auto">
          <div className="relative w-full max-w-md max-h-[88vh] flex flex-col rounded-2xl overflow-hidden my-auto bg-slate-900 border border-slate-700 shadow-2xl [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200">
            <div className="shrink-0 px-5 py-3.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Pencil className="w-4 h-4 text-blue-400 [body.light-theme_&]:text-blue-600" />
                <h3 className="text-sm font-black text-white [body.light-theme_&]:text-slate-900">
                  Edit Akun &amp; Role Karyawan
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setEditTargetUser(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleUpdateAccount} className="flex flex-col min-h-0 flex-1">
              <div className="flex-1 overflow-y-auto p-5 space-y-3.5 text-xs custom-scrollbar">
                <div className="rounded-xl p-3 bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <div className="text-[10.5px] font-semibold text-slate-400 [body.light-theme_&]:text-slate-500">
                    User ID
                  </div>
                  <div className="font-mono font-bold text-white [body.light-theme_&]:text-slate-900 mt-0.5">
                    {editTargetUser.userId}
                  </div>
                </div>

                {editModalError && (
                  <div className="rounded-xl px-3 py-2 bg-rose-500/10 border border-rose-500/30 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 [body.light-theme_&]:text-rose-700 font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>{editModalError}</span>
                  </div>
                )}

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={editFullName}
                    onChange={(e) => setEditFullName(e.target.value)}
                    placeholder="Nama lengkap karyawan"
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  />
                </div>

                <div className="space-y-1">
                  <label className="font-bold text-slate-300 [body.light-theme_&]:text-slate-700">
                    Role Akses
                  </label>
                  <select
                    value={editRole}
                    disabled={isSelfUser(editTargetUser.userId)}
                    onChange={(e) => setEditRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-white font-semibold disabled:opacity-60 disabled:cursor-not-allowed [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  {isSelfUser(editTargetUser.userId) && (
                    <p className="text-[10.5px] text-amber-400 [body.light-theme_&]:text-amber-700">
                      Role akun yang sedang aktif digunakan tidak dapat diubah.
                    </p>
                  )}
                  {editRole === 'KANVASER' && (
                    <p className="text-[10.5px] text-sky-400 [body.light-theme_&]:text-sky-700">
                      Role Sales &amp; Kanvaser hanya dapat mengakses menu Sales &amp; Kanvas (termasuk Lapor Armada / Kanvaser Mobile Pro).
                    </p>
                  )}
                </div>
              </div>

              <div className="shrink-0 px-5 py-3.5 border-t border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditTargetUser(null)}
                  className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:bg-slate-800 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-100 text-xs font-bold cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingAccount}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white force-text-white text-xs font-black disabled:opacity-50 cursor-pointer"
                >
                  {isUpdatingAccount ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AccountPinManagementPanel;

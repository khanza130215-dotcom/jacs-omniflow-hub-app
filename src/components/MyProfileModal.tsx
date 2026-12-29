import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  X,
  User,
  KeyRound,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  CalendarClock,
  BadgeCheck,
  Camera,
  Trash2,
  Upload,
} from 'lucide-react';
import { UserRole, getRoleMeta } from '../utils/rbac';
import { compressAvatarFile, getProfileInitials } from '../utils/profileAvatar';

interface ProfileDetails {
  userId: string;
  fullName: string;
  role: UserRole;
  status: 'ACTIVE' | 'LOCKED';
  lastPinUpdatedAt: string | null;
  createdAt: string | null;
  avatarUrl: string | null;
  isStoredAccount: boolean;
  canChangePin: boolean;
  storageMode?: string;
}

interface MyProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  authToken: string;
  userId: string;
  role: UserRole;
  initialFullName?: string;
  initialAvatarUrl?: string | null;
  onProfileUpdated?: (patch: { fullName?: string; avatarUrl?: string | null }) => void;
  onShowToast?: (msg: string) => void;
}

const formatDateTimeShort = (iso: string | null): string => {
  if (!iso) return 'Belum pernah diubah';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
};

export const MyProfileModal: React.FC<MyProfileModalProps> = ({
  isOpen,
  onClose,
  authToken,
  userId,
  role,
  initialFullName,
  initialAvatarUrl = null,
  onProfileUpdated,
  onShowToast,
}) => {
  const [activeTab, setActiveTab] = useState<'overview' | 'pin'>('overview');
  const [profile, setProfile] = useState<ProfileDetails>({
    userId,
    fullName: initialFullName || userId,
    role,
    status: 'ACTIVE',
    lastPinUpdatedAt: null,
    createdAt: null,
    avatarUrl: initialAvatarUrl,
    isStoredAccount: false,
    canChangePin: true,
  });
  const [isLoadingProfile, setIsLoadingProfile] = useState(false);

  // Avatar upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarSuccess, setAvatarSuccess] = useState<string | null>(null);

  // Change PIN form state
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showCurrentPin, setShowCurrentPin] = useState(false);
  const [showNewPin, setShowNewPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);
  const [isSubmittingPin, setIsSubmittingPin] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSuccess, setPinSuccess] = useState<string | null>(null);

  const resetPinForm = useCallback(() => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setShowCurrentPin(false);
    setShowNewPin(false);
    setShowConfirmPin(false);
    setPinError(null);
    setPinSuccess(null);
  }, []);

  useEffect(() => {
    if (!isOpen) return;

    setActiveTab('overview');
    setAvatarError(null);
    setAvatarSuccess(null);
    resetPinForm();
    setProfile((prev) => ({
      ...prev,
      userId,
      fullName: initialFullName || (prev.userId === userId ? prev.fullName : userId),
      avatarUrl: initialAvatarUrl !== undefined ? initialAvatarUrl : prev.avatarUrl,
      role,
    }));

    let cancelled = false;
    setIsLoadingProfile(true);
    fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then((res) => res.json().then((data) => ({ ok: res.ok, data })))
      .then(({ ok, data }) => {
        if (cancelled || !ok || !data?.user) return;
        const resolvedFullName = data.user.fullName || data.user.userId || userId;
        const resolvedAvatarUrl =
          typeof data.user.avatarUrl === 'string' && data.user.avatarUrl.trim()
            ? data.user.avatarUrl.trim()
            : null;
        setProfile({
          userId: data.user.userId || userId,
          fullName: resolvedFullName,
          role: (data.user.role as UserRole) || role,
          status: data.user.status === 'LOCKED' ? 'LOCKED' : 'ACTIVE',
          lastPinUpdatedAt: data.user.lastPinUpdatedAt || null,
          createdAt: data.user.createdAt || null,
          avatarUrl: resolvedAvatarUrl,
          isStoredAccount: Boolean(data.user.isStoredAccount),
          canChangePin: data.user.canChangePin !== false,
          storageMode: data.user.storageMode,
        });
        onProfileUpdated?.({ fullName: resolvedFullName, avatarUrl: resolvedAvatarUrl });
      })
      .catch(() => {
        // Keep current fallback state
      })
      .finally(() => {
        if (!cancelled) setIsLoadingProfile(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, authToken, userId, role, initialFullName, initialAvatarUrl, resetPinForm]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const roleMeta = getRoleMeta(role);
  const displayName = profile.fullName || profile.userId || roleMeta.shortLabel;
  const initials = getProfileInitials(displayName);

  const handleAvatarSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!file) return;

    setAvatarError(null);
    setAvatarSuccess(null);
    setIsUploadingAvatar(true);

    try {
      const compressedDataUrl = await compressAvatarFile(file);
      const res = await fetch('/api/auth/me/avatar', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ avatarDataUrl: compressedDataUrl }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setAvatarError(data?.message || 'Gagal mengunggah foto profil.');
        return;
      }

      const savedUrl = typeof data.avatarUrl === 'string' ? data.avatarUrl : compressedDataUrl;
      setProfile((prev) => ({ ...prev, avatarUrl: savedUrl }));
      onProfileUpdated?.({ fullName: displayName, avatarUrl: savedUrl });
      setAvatarSuccess('Foto profil berhasil diperbarui.');
      onShowToast?.('Foto profil berhasil disimpan.');
    } catch (err) {
      setAvatarError(err instanceof Error ? err.message : 'Gagal memproses foto profil.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleRemoveAvatar = async () => {
    if (!profile.avatarUrl) return;
    setAvatarError(null);
    setAvatarSuccess(null);
    setIsUploadingAvatar(true);

    try {
      const res = await fetch('/api/auth/me/avatar', {
        method: 'DELETE',
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setAvatarError(data?.message || 'Gagal menghapus foto profil.');
        return;
      }

      setProfile((prev) => ({ ...prev, avatarUrl: null }));
      onProfileUpdated?.({ fullName: displayName, avatarUrl: null });
      setAvatarSuccess('Foto profil berhasil dihapus.');
      onShowToast?.('Foto profil dihapus.');
    } catch {
      setAvatarError('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  const handleSubmitPin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError(null);
    setPinSuccess(null);

    const trimmedCurrent = currentPin.trim();
    const trimmedNew = newPin.trim();
    const trimmedConfirm = confirmPin.trim();

    if (!trimmedCurrent) {
      setPinError('PIN saat ini wajib diisi.');
      return;
    }
    if (trimmedNew.length < 4 || trimmedNew.length > 64) {
      setPinError('PIN baru harus terdiri dari minimal 4 karakter.');
      return;
    }
    if (trimmedNew !== trimmedConfirm) {
      setPinError('Konfirmasi PIN baru tidak cocok.');
      return;
    }
    if (trimmedCurrent === trimmedNew) {
      setPinError('PIN baru harus berbeda dari PIN saat ini.');
      return;
    }

    setIsSubmittingPin(true);
    try {
      const res = await fetch('/api/auth/me/pin', {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPin: trimmedCurrent,
          newPin: trimmedNew,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success) {
        setPinError(data?.message || 'Gagal memperbarui PIN. Silakan coba lagi.');
        return;
      }

      if (data.user) {
        setProfile((prev) => ({
          ...prev,
          status: data.user.status === 'LOCKED' ? 'LOCKED' : 'ACTIVE',
          lastPinUpdatedAt: data.user.lastPinUpdatedAt || new Date().toISOString(),
          isStoredAccount: true,
          canChangePin: true,
          storageMode: data.user.storageMode || prev.storageMode,
        }));
      }

      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinSuccess(data.message || 'PIN berhasil diperbarui.');
      onShowToast?.('PIN akun berhasil diperbarui.');
    } catch {
      setPinError('Tidak dapat terhubung ke server. Periksa koneksi Anda.');
    } finally {
      setIsSubmittingPin(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-950/70 [body.light-theme_&]:bg-slate-900/45 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="my-profile-modal-title"
    >
      <div
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-slate-900 border border-slate-700/80 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-2xl overflow-hidden max-h-[92dvh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Ringkas */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 bg-slate-900/95 [body.light-theme_&]:bg-slate-50/80 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {profile.avatarUrl ? (
              <img
                src={profile.avatarUrl}
                alt={displayName}
                className="w-10 h-10 rounded-full object-cover border border-cyan-400/70 [body.light-theme_&]:border-blue-500 shadow-sm shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white force-text-white font-black text-xs tracking-wider shadow-sm shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3
                  id="my-profile-modal-title"
                  className="text-sm font-black text-white [body.light-theme_&]:text-slate-900 truncate"
                >
                  Profil Saya
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 ${
                    profile.status === 'ACTIVE'
                      ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 [body.light-theme_&]:bg-emerald-600 [body.light-theme_&]:text-white [body.light-theme_&]:border-emerald-600 light-pill-emerald'
                      : 'bg-rose-500/15 text-rose-300 border border-rose-500/30 [body.light-theme_&]:bg-rose-600 [body.light-theme_&]:text-white [body.light-theme_&]:border-rose-600 light-pill-rose'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-current" />
                  {profile.status === 'ACTIVE' ? 'AKTIF' : 'TERKUNCI'}
                </span>
              </div>
              <p className="text-[11px] font-medium text-slate-400 [body.light-theme_&]:text-slate-600 truncate">
                {displayName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full flex items-center justify-center text-slate-400 hover:text-white hover:bg-slate-800 [body.light-theme_&]:text-slate-500 [body.light-theme_&]:hover:text-slate-900 [body.light-theme_&]:hover:bg-slate-200/80 transition-colors cursor-pointer shrink-0"
            aria-label="Tutup modal Profil Saya"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Segmented Pill Tabs */}
        <div className="px-4 pt-3 pb-2 shrink-0">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-full bg-slate-950/70 border border-slate-800 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200">
            <button
              type="button"
              onClick={() => {
                setActiveTab('overview');
                setPinError(null);
                setPinSuccess(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'overview'
                  ? 'bg-blue-600 text-white shadow-sm force-text-white light-pill-blue'
                  : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
              }`}
            >
              <User className="w-3.5 h-3.5" />
              <span>Ringkasan Profil</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('pin');
                setAvatarError(null);
                setAvatarSuccess(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-full text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'pin'
                  ? 'bg-blue-600 text-white shadow-sm force-text-white light-pill-blue'
                  : 'text-slate-400 hover:text-white [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Ganti PIN</span>
            </button>
          </div>
        </div>

        {/* Body Content */}
        <div className="px-4 pb-4 pt-1 overflow-y-auto">
          {activeTab === 'overview' ? (
            <div className="space-y-3">
              {/* Foto Profil Upload / Hapus */}
              <div className="p-3 rounded-xl bg-slate-950/50 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 flex items-center gap-3.5">
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={isUploadingAvatar}
                    className="relative group block rounded-full cursor-pointer disabled:cursor-wait focus:outline-none focus:ring-2 focus:ring-cyan-500"
                    title="Ubah foto profil"
                  >
                    {profile.avatarUrl ? (
                      <img
                        src={profile.avatarUrl}
                        alt={displayName}
                        className="w-16 h-16 rounded-full object-cover border-2 border-cyan-400/80 [body.light-theme_&]:border-blue-600 shadow-sm"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white force-text-white font-black text-lg tracking-wider border-2 border-cyan-400/60 [body.light-theme_&]:border-blue-600 shadow-sm">
                        {initials}
                      </div>
                    )}
                    <span className="absolute inset-0 rounded-full bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                      {isUploadingAvatar ? (
                        <Loader2 className="w-5 h-5 animate-spin" />
                      ) : (
                        <Camera className="w-5 h-5" />
                      )}
                    </span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={handleAvatarSelected}
                  />
                </div>

                <div className="flex-1 min-w-0 space-y-2">
                  <div>
                    <p className="text-xs font-bold text-white [body.light-theme_&]:text-slate-900">
                      Foto Profil
                    </p>
                    <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-500">
                      JPG, PNG, atau WebP • Maks. 2 MB (dikompresi otomatis)
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingAvatar}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white force-text-white shadow-sm light-pill-blue transition-colors cursor-pointer"
                    >
                      {isUploadingAvatar ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Upload className="w-3 h-3" />
                      )}
                      <span>{profile.avatarUrl ? 'Ganti Foto' : 'Upload Foto'}</span>
                    </button>
                    {profile.avatarUrl && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        disabled={isUploadingAvatar}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-bold bg-rose-500/15 hover:bg-rose-500/25 disabled:opacity-60 text-rose-300 border border-rose-500/30 [body.light-theme_&]:bg-white [body.light-theme_&]:text-rose-700 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:hover:bg-rose-50 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {avatarError && (
                <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 flex items-center gap-2 text-xs font-medium text-rose-300 [body.light-theme_&]:text-rose-700">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{avatarError}</span>
                </div>
              )}

              {avatarSuccess && (
                <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-200 flex items-center gap-2 text-xs font-medium text-emerald-300 [body.light-theme_&]:text-emerald-700">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{avatarSuccess}</span>
                </div>
              )}

              {/* Identitas Akun Ringkas */}
              <div className="grid grid-cols-2 gap-2">
                <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500">
                    User ID
                  </span>
                  <span className="block mt-0.5 text-xs font-mono font-bold text-white [body.light-theme_&]:text-slate-900 truncate">
                    {profile.userId}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500">
                    Nama / Label
                  </span>
                  <span className="block mt-0.5 text-xs font-bold text-white [body.light-theme_&]:text-slate-900 truncate">
                    {displayName}
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500">
                    Role Akses
                  </span>
                  <span className="inline-flex items-center gap-1 mt-0.5 text-xs font-bold text-cyan-300 [body.light-theme_&]:text-blue-700 truncate">
                    <BadgeCheck className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{roleMeta.name}</span>
                  </span>
                </div>
                <div className="p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200">
                  <span className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500">
                    Status Akun
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 mt-0.5 text-xs font-bold ${
                      profile.status === 'ACTIVE'
                        ? 'text-emerald-400 [body.light-theme_&]:text-emerald-700'
                        : 'text-rose-400 [body.light-theme_&]:text-rose-700'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-current" />
                    <span>{profile.status === 'ACTIVE' ? 'Aktif' : 'Terkunci'}</span>
                  </span>
                </div>
                <div className="col-span-2 p-2.5 rounded-xl bg-slate-800/60 border border-slate-700/60 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 [body.light-theme_&]:text-slate-500">
                    Pembaruan PIN Terakhir
                  </span>
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-200 [body.light-theme_&]:text-slate-700 truncate">
                    <CalendarClock className="w-3 h-3 shrink-0 text-slate-400 [body.light-theme_&]:text-slate-500" />
                    <span className="truncate">
                      {isLoadingProfile ? 'Memuat...' : formatDateTimeShort(profile.lastPinUpdatedAt)}
                    </span>
                  </span>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitPin} className="space-y-3 pt-1">
              {!profile.canChangePin ? (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-200 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-amber-400 [body.light-theme_&]:text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-200 [body.light-theme_&]:text-amber-800 leading-relaxed">
                    {profile.status === 'LOCKED'
                      ? 'Akun Anda sedang terkunci. Hubungi Manager / Owner untuk membuka kunci sebelum mengganti PIN.'
                      : 'Kredensial akun ini dikelola langsung melalui konfigurasi server sehingga PIN tidak dapat diubah dari halaman ini.'}
                  </p>
                </div>
              ) : (
                <>
                  {pinError && (
                    <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-500/30 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-200 flex items-center gap-2 text-xs font-medium text-rose-300 [body.light-theme_&]:text-rose-700">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{pinError}</span>
                    </div>
                  )}

                  {pinSuccess && (
                    <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-200 flex items-center gap-2 text-xs font-medium text-emerald-300 [body.light-theme_&]:text-emerald-700">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{pinSuccess}</span>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <div>
                      <label
                        htmlFor="profile-current-pin"
                        className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1"
                      >
                        PIN Saat Ini
                      </label>
                      <div className="relative">
                        <input
                          id="profile-current-pin"
                          type={showCurrentPin ? 'text' : 'password'}
                          value={currentPin}
                          onChange={(e) => setCurrentPin(e.target.value)}
                          autoComplete="current-password"
                          placeholder="Masukkan PIN lama Anda"
                          className="w-full px-3 py-2 pr-10 rounded-xl bg-slate-950/70 border border-slate-700 text-xs text-white placeholder-slate-500 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:placeholder-slate-400 focus:outline-none focus:border-cyan-500 [body.light-theme_&]:focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowCurrentPin((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-800 cursor-pointer"
                          aria-label={showCurrentPin ? 'Sembunyikan PIN saat ini' : 'Tampilkan PIN saat ini'}
                        >
                          {showCurrentPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="profile-new-pin"
                        className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1"
                      >
                        PIN Baru (min. 4 karakter)
                      </label>
                      <div className="relative">
                        <input
                          id="profile-new-pin"
                          type={showNewPin ? 'text' : 'password'}
                          value={newPin}
                          onChange={(e) => setNewPin(e.target.value)}
                          autoComplete="new-password"
                          placeholder="Buat PIN baru yang aman"
                          className="w-full px-3 py-2 pr-10 rounded-xl bg-slate-950/70 border border-slate-700 text-xs text-white placeholder-slate-500 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:placeholder-slate-400 focus:outline-none focus:border-cyan-500 [body.light-theme_&]:focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPin((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-800 cursor-pointer"
                          aria-label={showNewPin ? 'Sembunyikan PIN baru' : 'Tampilkan PIN baru'}
                        >
                          {showNewPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="profile-confirm-pin"
                        className="block text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 mb-1"
                      >
                        Konfirmasi PIN Baru
                      </label>
                      <div className="relative">
                        <input
                          id="profile-confirm-pin"
                          type={showConfirmPin ? 'text' : 'password'}
                          value={confirmPin}
                          onChange={(e) => setConfirmPin(e.target.value)}
                          autoComplete="new-password"
                          placeholder="Ulangi PIN baru"
                          className="w-full px-3 py-2 pr-10 rounded-xl bg-slate-950/70 border border-slate-700 text-xs text-white placeholder-slate-500 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 [body.light-theme_&]:placeholder-slate-400 focus:outline-none focus:border-cyan-500 [body.light-theme_&]:focus:border-blue-600"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPin((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white [body.light-theme_&]:hover:text-slate-800 cursor-pointer"
                          aria-label={
                            showConfirmPin ? 'Sembunyikan konfirmasi PIN' : 'Tampilkan konfirmasi PIN'
                          }
                        >
                          {showConfirmPin ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-500">
                    PIN baru di-enkripsi (hash acak) sebelum disimpan ke server. Salah verifikasi 5x berturut-turut akan mengunci akun sementara.
                  </p>

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={onClose}
                      className="px-3.5 py-2 rounded-full text-xs font-bold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:hover:bg-slate-200 transition-colors cursor-pointer"
                    >
                      Batal
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingPin}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white force-text-white shadow-sm light-pill-blue transition-colors cursor-pointer"
                    >
                      {isSubmittingPin ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>Menyimpan...</span>
                        </>
                      ) : (
                        <>
                          <KeyRound className="w-3.5 h-3.5" />
                          <span>Simpan PIN Baru</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};

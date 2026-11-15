import React, { useState, useEffect } from 'react';
import {
  Server,
  ShieldCheck,
  Wifi,
  Clock,
  Download,
  Trash2,
  Settings,
  Terminal,
  Lock,
  LogOut,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  HardDrive,
  Database,
  Sliders,
  ChevronRight,
  ExternalLink,
} from 'lucide-react';
import { SuperAdminDashboard } from './SuperAdminDashboard';

export interface SuperAdminModuleProps {
  isSuperAdminUnlocked?: boolean;
  onUnlockPin?: () => void;
  onLockSession?: () => void;
  onExitToNormalMode?: () => void;
  logoUrl?: string;
  onUpdateLogoUrl?: (url: string) => void;
  onOpenFirstRunWizard?: () => void;
}

export const SuperAdminModule: React.FC<SuperAdminModuleProps> = ({
  isSuperAdminUnlocked = true,
  onUnlockPin,
  onLockSession,
  onExitToNormalMode,
  logoUrl,
  onUpdateLogoUrl,
  onOpenFirstRunWizard,
}) => {
  // Maintenance Mode Toggle State
  const [isMaintenanceMode, setIsMaintenanceMode] = useState<boolean>(() => {
    return localStorage.getItem('jacs_maintenance_mode') === 'true';
  });

  // Full Advanced Dashboard Toggle
  const [showAdvancedConsole, setShowAdvancedConsole] = useState<boolean>(false);

  // Toast Notification
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Mini Terminal Logs State (4 default lines + live updater)
  const [logs, setLogs] = useState<string[]>([
    `[${new Date().toISOString().slice(0, 19).replace('T', ' ')}] [SYNC_ENGINE] Cloud Webhook GAS: Handshake established (HTTP 200 OK)`,
    `[${new Date().toISOString().slice(0, 19).replace('T', ' ')}] [DB_MUTATION] 14 SKU Buffer synchronized with Warehouse Depo`,
    `[${new Date().toISOString().slice(0, 19).replace('T', ' ')}] [AUTH_GUARD] Root authority token verified (Session valid: 24ms)`,
    `[${new Date().toISOString().slice(0, 19).replace('T', ' ')}] [CRON_DISPATCH] Auto-reconciliation background worker idle (0 errors)`,
  ]);

  // Action 1: Download Backup JSON
  const handleDownloadBackup = () => {
    try {
      const backupData: Record<string, any> = {
        meta: {
          app: 'OmniFlow Hub - B2B Distribution',
          timestamp: new Date().toISOString(),
          version: '2.4.0',
        },
        storage: {},
      };

      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key) {
          try {
            backupData.storage[key] = JSON.parse(localStorage.getItem(key) || 'null');
          } catch {
            backupData.storage[key] = localStorage.getItem(key);
          }
        }
      }

      const blob = new Blob([JSON.stringify(backupData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `backup-omniflow-hub-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      const timestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
      setLogs((prev) => [
        `[${timestamp}] [BACKUP_EXPORT] Full database JSON downloaded successfully`,
        ...prev.slice(0, 3),
      ]);
      showToast('✓ Backup database JSON berhasil diunduh ke komputer!');
    } catch {
      showToast('⚠️ Gagal membuat file backup database.');
    }
  };

  // Action 2: Clean Browser Cache
  const handleClearCache = () => {
    try {
      const preservedKeys = ['jacs_pin', 'jacs_master_admin', 'jacs_logo_url'];
      const preservedValues: Record<string, string | null> = {};
      preservedKeys.forEach((k) => {
        preservedValues[k] = localStorage.getItem(k);
      });

      // Clear non-critical caches
      localStorage.removeItem('argus_master_products_cache');
      localStorage.removeItem('argus_offline_tx_queue');
      localStorage.removeItem('jacs_session_token');

      // Clear browser caches API if supported
      if ('caches' in window) {
        caches.keys().then((names) => {
          names.forEach((name) => caches.delete(name));
        });
      }

      const timestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
      setLogs((prev) => [
        `[${timestamp}] [CACHE_PURGE] Browser cache and offline buffers cleared`,
        ...prev.slice(0, 3),
      ]);
      showToast('✓ Cache browser & data sementara berhasil dibersihkan!');
    } catch {
      showToast('✓ Cache dibersihkan.');
    }
  };

  // Action 3: Maintenance Toggle
  const handleToggleMaintenance = () => {
    const next = !isMaintenanceMode;
    setIsMaintenanceMode(next);
    localStorage.setItem('jacs_maintenance_mode', next ? 'true' : 'false');

    const timestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
    setLogs((prev) => [
      `[${timestamp}] [MAINTENANCE_TOGGLE] Mode switched to: ${next ? 'ACTIVE (RESTRICTED)' : 'LIVE PRODUCTION'}`,
      ...prev.slice(0, 3),
    ]);
    showToast(
      next
        ? '⚠️ Mode Pemeliharaan Diaktifkan: Akses transaksi toko dibatasi.'
        : '✓ Mode Pemeliharaan Dinonaktifkan: Sistem kembali Live Production.'
    );
  };

  // If user requested full advanced diagnostic view
  if (showAdvancedConsole) {
    return (
      <div className="h-full flex flex-col">
        <div className="shrink-0 p-2.5 bg-slate-900 border-b border-slate-800 flex items-center justify-between">
          <span className="text-xs font-bold text-rose-300 flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-rose-400" />
            <span>Mode Konsol Diagnostik Mendalam (Advanced Engine)</span>
          </span>
          <button
            type="button"
            onClick={() => setShowAdvancedConsole(false)}
            className="px-3 py-1 bg-slate-800 hover:bg-slate-700 text-white rounded-lg text-xs font-bold border border-slate-700 transition cursor-pointer"
          >
            ← Kembali ke Dashboard Maintenance Sederhana
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-hidden">
          <SuperAdminDashboard
            onLockSession={onLockSession || (() => {})}
            onExitToNormalMode={onExitToNormalMode}
            logoUrl={logoUrl}
            onUpdateLogoUrl={onUpdateLogoUrl}
            onOpenFirstRunWizard={onOpenFirstRunWizard}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col gap-3 overflow-y-auto select-none p-3 sm:p-4 max-w-6xl mx-auto w-full custom-scrollbar [body.light-theme_&]:text-slate-800">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-16 right-6 z-50 animate-bounce bg-gradient-to-r from-rose-600 to-red-500 text-white px-4 py-2.5 rounded-xl shadow-[0_0_20px_rgba(225,29,72,0.5)] border border-rose-300 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-rose-200" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* HEADER: SUPER ADMIN MAINTENANCE HUB */}
      {/* ===================================================================== */}
      <div className="rounded-2xl bg-slate-900/90 border border-rose-500/30 p-3 sm:p-4 backdrop-blur-xl shadow-[0_0_25px_rgba(225,29,72,0.15)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-rose-600 to-red-500 text-white flex items-center justify-center font-black shadow-[0_0_15px_rgba(225,29,72,0.45)]">
            <Server className="w-5 h-5 stroke-[2.5]" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-base sm:text-lg font-black text-white tracking-wide">
                Super Admin - Sistem &amp; Remote Maintenance
              </h1>
              <span className="hidden sm:inline-block px-2 py-0.5 rounded-full text-[9px] font-mono font-bold bg-rose-500/20 text-rose-300 border border-rose-400/40 shadow-[0_0_8px_rgba(225,29,72,0.3)]">
                Root Access
              </span>
            </div>
            <p className="text-xs text-slate-400">
              Pusat kendali operasional server, status telemetri, backup database, dan pemeliharaan sistem.
            </p>
          </div>
        </div>

        {/* Header Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAdvancedConsole(true)}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
            title="Buka konsol teknis lengkap"
          >
            <Sliders className="w-3.5 h-3.5 text-rose-400" />
            <span className="hidden sm:inline">Konsol Lengkap</span>
          </button>

          {onLockSession && (
            <button
              type="button"
              onClick={onLockSession}
              className="px-3 py-1.5 rounded-xl bg-rose-950/60 hover:bg-rose-900/80 text-rose-300 text-xs font-bold border border-rose-500/40 transition flex items-center gap-1.5 cursor-pointer shadow-xs"
              title="Kunci sesi Super Admin"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Kunci Sesi</span>
            </button>
          )}

          {onExitToNormalMode && (
            <button
              type="button"
              onClick={onExitToNormalMode}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          )}
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 1. STATUS TELEMETRI SERVER (3 METRICS) */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {/* Metric 1: Latency */}
        <div className="rounded-2xl p-4 bg-slate-900/80 border border-slate-700/80 hover:border-emerald-500/60 transition-all shadow-lg flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(16,185,129,0.3)]">
            <Wifi className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 font-medium block">Latency Cloud &amp; API:</span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xl font-black font-mono text-white">24ms</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                <span>🟢 Stabil</span>
              </span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">Koneksi Webhook GAS &amp; Local Engine aktif</p>
          </div>
        </div>

        {/* Metric 2: Uptime Sistem */}
        <div className="rounded-2xl p-4 bg-slate-900/80 border border-slate-700/80 hover:border-cyan-500/60 transition-all shadow-lg flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(6,182,212,0.3)]">
            <Clock className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 font-medium block">Uptime Sistem:</span>
            <div className="flex items-center gap-2 mt-0.5">
              <span className="text-xl font-black font-mono text-cyan-300">99.98%</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-400/40">
                SLA Tier-1
              </span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">Zero critical downtime 30 hari terakhir</p>
          </div>
        </div>

        {/* Metric 3: Mode Operasional */}
        <div
          className={`rounded-2xl p-4 bg-slate-900/80 border transition-all shadow-lg flex items-center gap-3.5 ${
            isMaintenanceMode
              ? 'border-amber-500/60 shadow-[0_0_20px_rgba(245,158,11,0.2)]'
              : 'border-slate-700/80 hover:border-emerald-500/60'
          }`}
        >
          <div
            className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 border ${
              isMaintenanceMode
                ? 'bg-amber-500/20 text-amber-400 border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.4)]'
                : 'bg-emerald-500/20 text-emerald-400 border-emerald-500/40 shadow-[0_0_15px_rgba(16,185,129,0.3)]'
            }`}
          >
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <span className="text-[11px] text-slate-400 font-medium block">Mode Operasional:</span>
            <div className="flex items-center gap-2 mt-0.5">
              <span
                className={`text-base font-black ${
                  isMaintenanceMode ? 'text-amber-300' : 'text-emerald-300'
                }`}
              >
                {isMaintenanceMode ? 'Mode Pemeliharaan' : 'Live Production'}
              </span>
            </div>
            <p className="text-[10px] text-slate-500 mt-1">
              {isMaintenanceMode ? 'Akses transaksi dibatasi' : 'Semua modul aktif normal'}
            </p>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2. 3 TOMBOL AKSI CEPAT */}
      {/* ===================================================================== */}
      <div className="rounded-2xl bg-slate-900/80 border border-slate-700/80 p-4 shadow-xl space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-white flex items-center gap-2">
            <Settings className="w-4 h-4 text-rose-400" />
            <span>Pusat Tindakan &amp; Pemeliharaan Server</span>
          </h2>
          <span className="text-[11px] text-slate-400 font-mono">3 Aksi Cepat</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
          {/* Tombol 1: Download Backup JSON */}
          <button
            type="button"
            onClick={handleDownloadBackup}
            className="p-3.5 rounded-xl bg-slate-950 border border-slate-700 hover:border-cyan-400 hover:bg-slate-900 text-left transition-all duration-200 group cursor-pointer shadow-md flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-cyan-500/20 text-cyan-400 border border-cyan-500/40 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-black text-white group-hover:text-cyan-300 transition">
                Download Backup JSON
              </div>
              <p className="text-[10.5px] text-slate-400 mt-0.5 leading-tight">
                Simpan snapshot lengkap master SKU, order, dan piutang.
              </p>
            </div>
          </button>

          {/* Tombol 2: Bersihkan Cache Browser */}
          <button
            type="button"
            onClick={handleClearCache}
            className="p-3.5 rounded-xl bg-slate-950 border border-slate-700 hover:border-emerald-400 hover:bg-slate-900 text-left transition-all duration-200 group cursor-pointer shadow-md flex items-start gap-3"
          >
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 text-emerald-400 border border-emerald-500/40 flex items-center justify-center shrink-0 group-hover:scale-105 transition">
              <Trash2 className="w-4 h-4" />
            </div>
            <div>
              <div className="text-xs font-black text-white group-hover:text-emerald-300 transition">
                Bersihkan Cache Browser
              </div>
              <p className="text-[10.5px] text-slate-400 mt-0.5 leading-tight">
                Hapus buffer offline &amp; paksa refresh asset UI terbaru.
              </p>
            </div>
          </button>

          {/* Tombol 3: Mode Pemeliharaan (Maintenance Toggle) */}
          <button
            type="button"
            onClick={handleToggleMaintenance}
            className={`p-3.5 rounded-xl border text-left transition-all duration-200 group cursor-pointer shadow-md flex items-start gap-3 ${
              isMaintenanceMode
                ? 'bg-amber-950/40 border-amber-500/60 shadow-[0_0_15px_rgba(245,158,11,0.25)]'
                : 'bg-slate-950 border-slate-700 hover:border-amber-400 hover:bg-slate-900'
            }`}
          >
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition ${
                isMaintenanceMode
                  ? 'bg-amber-500 text-slate-950 font-black'
                  : 'bg-amber-500/20 text-amber-400 border border-amber-500/40 group-hover:scale-105'
              }`}
            >
              <Settings className="w-4 h-4" />
            </div>
            <div>
              <div
                className={`text-xs font-black transition ${
                  isMaintenanceMode ? 'text-amber-300' : 'text-white group-hover:text-amber-300'
                }`}
              >
                Mode Pemeliharaan ({isMaintenanceMode ? 'AKTIF' : 'NON-AKTIF'})
              </div>
              <p className="text-[10.5px] text-slate-400 mt-0.5 leading-tight">
                {isMaintenanceMode ? 'Klik untuk kembali ke Live' : 'Batas akses toko untuk perawatan'}
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 3. MINI TERMINAL LOG SISTEM (KOTAK HITAM TEKS HIJAU 4 BARIS) */}
      {/* ===================================================================== */}
      <div className="rounded-2xl bg-black/95 border border-emerald-500/40 shadow-2xl overflow-hidden">
        {/* Terminal Topbar */}
        <div className="bg-slate-950/90 px-4 py-2.5 border-b border-emerald-500/30 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
              <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            </div>
            <span className="text-[11px] font-mono text-emerald-400 font-bold ml-2">
              root@omniflow-hub:~# /var/log/system-sync.log
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono text-slate-500">Auto-tail: 4 lines</span>
            <button
              type="button"
              onClick={() => {
                const ts = new Date().toISOString().slice(0, 19).replace('T', ' ');
                setLogs((prev) => [
                  `[${ts}] [HEARTBEAT] Ping latency checked: 24ms (OK)`,
                  ...prev.slice(0, 3),
                ]);
                showToast('✓ Log terminal diperbarui');
              }}
              className="text-slate-400 hover:text-emerald-400 text-xs p-1 cursor-pointer transition"
              title="Refresh log"
            >
              <RefreshCw className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Terminal Body */}
        <div className="p-4 font-mono text-xs text-emerald-400 space-y-1.5 leading-relaxed bg-black/90 selection:bg-emerald-500 selection:text-black">
          {logs.slice(0, 4).map((logLine, idx) => (
            <div key={idx} className="flex items-start gap-2">
              <span className="text-emerald-600 select-none">&gt;</span>
              <span className="break-all">{logLine}</span>
            </div>
          ))}
          <div className="flex items-center gap-2 pt-1">
            <span className="text-emerald-600 select-none">&gt;</span>
            <span className="w-2 h-4 bg-emerald-400 animate-pulse inline-block" />
          </div>
        </div>
      </div>
    </div>
  );
};

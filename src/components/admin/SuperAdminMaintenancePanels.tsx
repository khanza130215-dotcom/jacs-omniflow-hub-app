import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Database,
  Download,
  HardDrive,
  Layers,
  Lock,
  RefreshCw,
  RotateCcw,
  Send,
  Server,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  Terminal,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { useOmniFlow } from '../../context/OmniFlowContext';
import {
  getHardwareFingerprint,
  getMasterAdminAuditLogs,
  logMasterAdminAction,
} from '../../utils/rootAuthority';
import { createDefaultB2bCoa } from '../../utils/accounting';
import { getGasWebhookUrl, testGasWebhookConnection } from '../../utils/cloudSync';
import {
  isSupabaseConfigured,
  OMNIFLOW_SUPABASE_TABLES,
  supabase,
} from '../../lib/supabaseClient';
import {
  executeCleanZeroStateReset,
  seedModuleData,
} from '../../services/dataTestingService';
import {
  ARMADA_LIST,
  CUSTOMER_MASTER,
  DEFAULT_DISPATCH_ASSIGNMENTS,
  DEFAULT_DRIVER_CARGO_MAP,
  EMPLOYEES,
  INITIAL_KASIR_TRANSACTIONS,
  INITIAL_PETTY_CASH,
  MASTER_PRODUCTS,
  RECEIVABLES,
  RECENT_ORDERS,
} from '../../data/mockData';
import {
  clearRuntimeErrorLogs,
  getRuntimeErrorLogs,
  isMaintenanceModeEnabled,
  logRuntimeError,
  MAINTENANCE_MODE_EVENT,
  RUNTIME_ERROR_EVENT,
  RuntimeErrorEntry,
  setMaintenanceModeEnabled,
} from '../../utils/runtimeErrorLog';

interface HealthPayload {
  status?: string;
  hasApiKey?: boolean;
  storageMode?: string;
  needsSuperadminSetup?: boolean;
  runtime?: string;
  timestamp?: string;
}

interface DiagnosisIssue {
  title: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  description: string;
  action: string;
}

interface DiagnosisResult {
  overallScore: number;
  healthGrade: string;
  databaseIntegrity: string;
  syncIntegrity: string;
  recommendationSummary: string;
  issuesFound: DiagnosisIssue[];
  optimizations: string[];
  source?: string;
  timestamp?: string;
}

interface PanelCommonProps {
  onShowToast?: (message: string, type?: 'success' | 'warning') => void;
}

const EXCLUDED_BACKUP_KEY_PATTERNS = [/token/i, /secret/i, /session/i, /password/i];

function shouldSkipBackupKey(key: string): boolean {
  return EXCLUDED_BACKUP_KEY_PATTERNS.some((rx) => rx.test(key));
}

function formatShortTime(iso?: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function measureLocalStorage(): { usedKb: number; itemCount: number; percent: number } {
  try {
    let totalBytes = 0;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key) {
        const val = localStorage.getItem(key) || '';
        totalBytes += (key.length + val.length) * 2;
      }
    }
    const usedKb = Math.round(totalBytes / 1024);
    const percent = Math.min(Math.round((usedKb / 5120) * 100), 100);
    return { usedKb, itemCount: localStorage.length, percent };
  } catch {
    return { usedKb: 0, itemCount: 0, percent: 0 };
  }
}

interface SyncBackendProbe {
  target: 'Local' | 'GAS' | 'Supabase';
  status: 'ok' | 'skip' | 'error';
  latencyMs: number;
  detail: string;
}

interface SyncTestResult {
  overall: 'success' | 'partial' | 'error';
  totalLatencyMs: number;
  recordCount: number;
  testedAt: string;
  probes: SyncBackendProbe[];
}

/* ===================================================================== */
/* PANEL 1: MAINTENANCE SISTEM                                           */
/* ===================================================================== */
export const SystemMaintenancePanel: React.FC<PanelCommonProps> = ({ onShowToast }) => {
  const { state, dispatch } = useOmniFlow();
  const restoreInputRef = useRef<HTMLInputElement | null>(null);

  const [healthStatus, setHealthStatus] = useState<'checking' | 'online' | 'offline'>('checking');
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);
  const [healthData, setHealthData] = useState<HealthPayload | null>(null);
  const [storageInfo, setStorageInfo] = useState(() => measureLocalStorage());
  const [gasUrl, setGasUrl] = useState<string>(() => getGasWebhookUrl());
  const [dataMode, setDataMode] = useState<'CLEAN' | 'SIMULATION'>(() => {
    try {
      return localStorage.getItem('omni_data_mode') === 'CLEAN' ? 'CLEAN' : 'SIMULATION';
    } catch {
      return 'SIMULATION';
    }
  });

  const [isSyncTesting, setIsSyncTesting] = useState(false);
  const [syncResult, setSyncResult] = useState<SyncTestResult | null>(null);
  const [isSeedingDummy, setIsSeedingDummy] = useState(false);
  const [isCleaningData, setIsCleaningData] = useState(false);

  const [isMaintenanceMode, setIsMaintenanceMode] = useState<boolean>(() =>
    isMaintenanceModeEnabled()
  );
  const [runtimeErrors, setRuntimeErrors] = useState<RuntimeErrorEntry[]>(() =>
    getRuntimeErrorLogs()
  );
  const [copiedLogs, setCopiedLogs] = useState(false);

  const [isResetCoaModalOpen, setIsResetCoaModalOpen] = useState(false);
  const [isCleanModalOpen, setIsCleanModalOpen] = useState(false);
  const [pendingRestoreEntries, setPendingRestoreEntries] = useState<
    Record<string, string> | null
  >(null);
  const [pendingRestoreFileName, setPendingRestoreFileName] = useState<string>('');

  const hardwareFingerprint = useMemo(() => getHardwareFingerprint(), []);
  const defaultCoaCount = useMemo(() => createDefaultB2bCoa().length, []);
  const supabaseClientReady = useMemo(() => isSupabaseConfigured(), []);
  const supabaseServerActive = healthData?.storageMode === 'supabase';
  const gasConfigured = Boolean(gasUrl && gasUrl.trim().length > 8);

  const operationalRecordCount = useMemo(
    () =>
      state.products.length +
      state.customers.length +
      state.deliveryNotes.length +
      state.invoices.length +
      state.piutang.length +
      state.armada.length +
      state.employees.length +
      state.pettyCashList.length,
    [
      state.products.length,
      state.customers.length,
      state.deliveryNotes.length,
      state.invoices.length,
      state.piutang.length,
      state.armada.length,
      state.employees.length,
      state.pettyCashList.length,
    ]
  );

  const isZeroState =
    dataMode === 'CLEAN' ||
    (state.deliveryNotes.length === 0 &&
      state.invoices.length === 0 &&
      state.piutang.length === 0 &&
      state.armada.length === 0 &&
      state.products.length === 0);

  const checkConnection = useCallback(
    async (notify = false) => {
      setHealthStatus('checking');
      setStorageInfo(measureLocalStorage());
      setGasUrl(getGasWebhookUrl());
      const start = performance.now();
      try {
        const res = await fetch('/api/health', { cache: 'no-store' });
        const latency = Math.round(performance.now() - start);
        if (!res.ok) {
          setHealthStatus('offline');
          setHealthLatencyMs(null);
          logRuntimeError('API /api/health', `HTTP ${res.status} saat cek koneksi`, 'error');
          if (notify) onShowToast?.(`Cek koneksi gagal (HTTP ${res.status}).`, 'warning');
          return;
        }
        const data = (await res.json()) as HealthPayload;
        setHealthData(data);
        setHealthLatencyMs(latency);
        setHealthStatus('online');
        if (notify) {
          onShowToast?.(
            `✓ Koneksi OK (${latency} ms) • Mode: ${
              data.storageMode === 'supabase' ? 'Supabase' : 'Local Store'
            }.`
          );
        }
      } catch (err: any) {
        setHealthStatus('offline');
        setHealthLatencyMs(null);
        logRuntimeError(
          'API /api/health',
          err?.message || 'Tidak dapat menjangkau server backend',
          'error'
        );
        if (notify) onShowToast?.('Gagal menghubungi server backend.', 'warning');
      }
    },
    [onShowToast]
  );

  useEffect(() => {
    void checkConnection(false);
  }, [checkConnection]);

  useEffect(() => {
    const refreshErrors = () => setRuntimeErrors(getRuntimeErrorLogs());
    const refreshMaintenance = () => setIsMaintenanceMode(isMaintenanceModeEnabled());
    const refreshGas = () => setGasUrl(getGasWebhookUrl());
    window.addEventListener(RUNTIME_ERROR_EVENT, refreshErrors);
    window.addEventListener(MAINTENANCE_MODE_EVENT, refreshMaintenance);
    window.addEventListener('gas_url_changed', refreshGas);
    window.addEventListener('storage', refreshMaintenance);
    return () => {
      window.removeEventListener(RUNTIME_ERROR_EVENT, refreshErrors);
      window.removeEventListener(MAINTENANCE_MODE_EVENT, refreshMaintenance);
      window.removeEventListener('gas_url_changed', refreshGas);
      window.removeEventListener('storage', refreshMaintenance);
    };
  }, []);

  const combinedLogs = useMemo(() => {
    const auditWarnings = getMasterAdminAuditLogs()
      .filter((l) => l.severity === 'warning' || l.severity === 'critical')
      .slice(0, 15)
      .map<RuntimeErrorEntry>((l) => ({
        id: `AUD-${l.id}`,
        timestamp: l.timestamp,
        module: l.action,
        message: l.details,
        severity: l.severity === 'critical' ? 'error' : 'warning',
      }));
    return [...runtimeErrors, ...auditWarnings].sort((a, b) =>
      b.timestamp.localeCompare(a.timestamp)
    );
  }, [runtimeErrors]);

  const handleRunSyncTest = async () => {
    if (isSyncTesting) return;
    setIsSyncTesting(true);
    const totalStart = performance.now();
    const probes: SyncBackendProbe[] = [];

    // 1. Local Browser Storage round-trip write/read/delete probe
    const localStart = performance.now();
    try {
      const probeKey = '__omniflow_sync_probe__';
      const probeVal = `sync-${Date.now()}`;
      localStorage.setItem(probeKey, probeVal);
      const readBack = localStorage.getItem(probeKey);
      localStorage.removeItem(probeKey);
      const localMs = Math.max(1, Math.round(performance.now() - localStart));
      if (readBack !== probeVal) {
        throw new Error('Data baca tidak cocok dengan data tulis');
      }
      probes.push({
        target: 'Local',
        status: 'ok',
        latencyMs: localMs,
        detail: `Write/Read OK (${operationalRecordCount} record)`,
      });
    } catch (err: any) {
      probes.push({
        target: 'Local',
        status: 'error',
        latencyMs: Math.round(performance.now() - localStart),
        detail: err?.message || 'Gagal akses localStorage',
      });
    }

    // 2. Google Apps Script (GAS) Webhook probe
    const currentGasUrl = getGasWebhookUrl();
    if (currentGasUrl && currentGasUrl.trim().length > 8) {
      const gasStart = performance.now();
      try {
        const res = await testGasWebhookConnection(currentGasUrl.trim());
        const gasMs = Math.round(performance.now() - gasStart);
        probes.push({
          target: 'GAS',
          status: res.success ? 'ok' : 'error',
          latencyMs: gasMs,
          detail: res.success ? 'Push webhook terkirim' : res.message,
        });
      } catch (err: any) {
        probes.push({
          target: 'GAS',
          status: 'error',
          latencyMs: Math.round(performance.now() - gasStart),
          detail: err?.message || 'Gagal push GAS',
        });
      }
    } else {
      probes.push({
        target: 'GAS',
        status: 'skip',
        latencyMs: 0,
        detail: 'Belum dikonfigurasi',
      });
    }

    // 3. Supabase (PostgreSQL Cloud) probe
    if (supabaseServerActive || supabaseClientReady) {
      const supaStart = performance.now();
      try {
        if (supabase) {
          const { error, count } = await supabase
            .from(OMNIFLOW_SUPABASE_TABLES.stateSnapshots)
            .select('*', { count: 'exact', head: true });
          const supaMs = Math.round(performance.now() - supaStart);
          if (error) {
            // Fallback verify via /api/health if table restricted/missing
            const healthRes = await fetch('/api/health', { cache: 'no-store' });
            const healthMs = Math.round(performance.now() - supaStart);
            if (healthRes.ok) {
              probes.push({
                target: 'Supabase',
                status: 'ok',
                latencyMs: healthMs,
                detail: `API Cloud OK (tabel snapshot: ${error.code || 'terbatas'})`,
              });
            } else {
              probes.push({
                target: 'Supabase',
                status: 'error',
                latencyMs: supaMs,
                detail: error.message || 'Gagal baca Supabase',
              });
            }
          } else {
            probes.push({
              target: 'Supabase',
              status: 'ok',
              latencyMs: supaMs,
              detail: `Read OK (${count ?? 0} snapshot)`,
            });
          }
        } else {
          const res = await fetch('/api/health', { cache: 'no-store' });
          const supaMs = Math.round(performance.now() - supaStart);
          const data = (await res.json()) as HealthPayload;
          if (res.ok && data.storageMode === 'supabase') {
            probes.push({
              target: 'Supabase',
              status: 'ok',
              latencyMs: supaMs,
              detail: 'Server Postgres terhubung',
            });
          } else {
            probes.push({
              target: 'Supabase',
              status: 'error',
              latencyMs: supaMs,
              detail: `HTTP ${res.status} / mode ${data.storageMode || 'unknown'}`,
            });
          }
        }
      } catch (err: any) {
        probes.push({
          target: 'Supabase',
          status: 'error',
          latencyMs: Math.round(performance.now() - supaStart),
          detail: err?.message || 'Gagal koneksi Supabase',
        });
      }
    } else {
      probes.push({
        target: 'Supabase',
        status: 'skip',
        latencyMs: 0,
        detail: 'Belum dikonfigurasi',
      });
    }

    const totalLatencyMs = Math.round(performance.now() - totalStart);
    const activeProbes = probes.filter((p) => p.status !== 'skip');
    const okCount = activeProbes.filter((p) => p.status === 'ok').length;
    const errCount = activeProbes.filter((p) => p.status === 'error').length;
    const overall: SyncTestResult['overall'] =
      errCount === 0 ? 'success' : okCount > 0 ? 'partial' : 'error';

    const testedAt = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    setSyncResult({
      overall,
      totalLatencyMs,
      recordCount: operationalRecordCount,
      testedAt,
      probes,
    });
    setStorageInfo(measureLocalStorage());

    const summaryText = `Uji Sync ${
      overall === 'success' ? 'BERHASIL' : overall === 'partial' ? 'SEBAGIAN' : 'GAGAL'
    } • ${operationalRecordCount} record • ${totalLatencyMs} ms (${probes
      .map((p) => `${p.target}:${p.status.toUpperCase()}${p.latencyMs ? `/${p.latencyMs}ms` : ''}`)
      .join(', ')})`;

    logRuntimeError(
      'Uji Fitur Sync',
      summaryText,
      overall === 'success' ? 'info' : overall === 'partial' ? 'warning' : 'error'
    );
    logMasterAdminAction(
      'SYNC_TEST_RUN',
      summaryText,
      overall === 'success' ? 'info' : 'warning'
    );

    onShowToast?.(
      overall === 'success'
        ? `✓ Uji Sync berhasil (${operationalRecordCount} record, ${totalLatencyMs} ms).`
        : overall === 'partial'
        ? `Uji Sync selesai sebagian (${totalLatencyMs} ms). Cek log sistem.`
        : 'Uji Sync gagal. Periksa koneksi backend & log sistem.',
      overall === 'success' ? 'success' : 'warning'
    );
    setIsSyncTesting(false);
  };

  const handleSeedDummyMode = async () => {
    if (isSeedingDummy) return;
    setIsSeedingDummy(true);
    try {
      await seedModuleData('ALL_ONE_CLICK', dispatch, state);
      dispatch({ type: 'SET_PRODUCTS', payload: MASTER_PRODUCTS });
      dispatch({ type: 'SET_CUSTOMERS', payload: CUSTOMER_MASTER });
      dispatch({ type: 'SET_DELIVERY_NOTES', payload: RECENT_ORDERS });
      dispatch({ type: 'SET_INVOICES', payload: INITIAL_KASIR_TRANSACTIONS });
      dispatch({ type: 'SET_PIUTANG', payload: RECEIVABLES });
      dispatch({ type: 'SET_ARMADA', payload: ARMADA_LIST });
      dispatch({ type: 'SET_EMPLOYEES', payload: EMPLOYEES });
      dispatch({ type: 'SET_DISPATCH_ASSIGNMENTS', payload: DEFAULT_DISPATCH_ASSIGNMENTS });
      dispatch({ type: 'SET_DRIVER_CARGO_MAP', payload: DEFAULT_DRIVER_CARGO_MAP });
      dispatch({ type: 'SET_PETTY_CASH_LIST', payload: INITIAL_PETTY_CASH });
      if (state.coaAccounts.length < defaultCoaCount) {
        dispatch({ type: 'RESET_DEFAULT_COA' });
      }
      try {
        localStorage.setItem('omni_data_mode', 'SIMULATION');
      } catch {
        // ignore
      }
      setDataMode('SIMULATION');
      setStorageInfo(measureLocalStorage());
      const msg = `Mode Dummy diaktifkan: ${ARMADA_LIST.length} armada, ${MASTER_PRODUCTS.length} SKU, ${CUSTOMER_MASTER.length} toko, ${RECENT_ORDERS.length} order & sampel kas kecil.`;
      logRuntimeError('Mode Dummy Seed', msg, 'info');
      logMasterAdminAction('MODE_DUMMY_SEED', msg, 'info');
      onShowToast?.('✓ Mode Dummy berhasil diisi! Seluruh alur uji siap dijalankan.');
    } catch (err: any) {
      logRuntimeError('Mode Dummy Seed', err?.message || 'Gagal seed data dummy', 'error');
      onShowToast?.(`Gagal mengisi data dummy: ${err?.message || 'Error'}`, 'warning');
    } finally {
      setIsSeedingDummy(false);
    }
  };

  const handleConfirmCleanMode = async () => {
    setIsCleaningData(true);
    try {
      await executeCleanZeroStateReset(dispatch, state);
      if (state.coaAccounts.length !== defaultCoaCount) {
        dispatch({ type: 'RESET_DEFAULT_COA' });
      }
      setDataMode('CLEAN');
      setIsCleanModalOpen(false);
      setStorageInfo(measureLocalStorage());
      const msg = `Mode Clean aktif: seluruh data transaksi/operasional uji dibersihkan. Akun login, PIN & ${defaultCoaCount} COA standar B2B tetap dipertahankan.`;
      logRuntimeError('Mode Clean Reset', msg, 'warning');
      logMasterAdminAction('MODE_CLEAN_RESET', msg, 'warning');
      onShowToast?.('✓ Mode Clean selesai! Aplikasi siap produksi (login, PIN & 24 COA aman).');
    } catch (err: any) {
      logRuntimeError('Mode Clean Reset', err?.message || 'Gagal membersihkan data uji', 'error');
      onShowToast?.('Gagal menjalankan Mode Clean.', 'warning');
    } finally {
      setIsCleaningData(false);
    }
  };

  const handleToggleMaintenance = () => {
    const next = !isMaintenanceMode;
    setMaintenanceModeEnabled(next);
    setIsMaintenanceMode(next);
    logRuntimeError(
      'Mode Maintenance',
      next
        ? 'Mode Maintenance DIAKTIFKAN — akses pengguna non-superadmin dikunci sementara.'
        : 'Mode Maintenance DINONAKTIFKAN — sistem kembali normal.',
      next ? 'warning' : 'info'
    );
    logMasterAdminAction(
      'MAINTENANCE_MODE_TOGGLE',
      next
        ? 'Mode Maintenance DIAKTIFKAN — akses pengguna non-superadmin dikunci sementara.'
        : 'Mode Maintenance DINONAKTIFKAN — sistem kembali normal untuk seluruh pengguna.',
      next ? 'warning' : 'info'
    );
    onShowToast?.(
      next
        ? 'Mode Maintenance aktif: akses non-superadmin dikunci sementara.'
        : '✓ Mode Maintenance dimatikan: semua pengguna dapat mengakses sistem.',
      next ? 'warning' : 'success'
    );
  };

  const handleCopyLogs = async () => {
    if (combinedLogs.length === 0) {
      onShowToast?.('Tidak ada log untuk disalin.', 'warning');
      return;
    }
    const text = combinedLogs
      .map(
        (item) =>
          `[${formatShortTime(item.timestamp)}] [${item.severity.toUpperCase()}] [${item.module}] ${item.message}`
      )
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 1800);
      onShowToast?.('✓ Log sistem berhasil disalin ke clipboard.');
    } catch {
      onShowToast?.('Gagal menyalin log ke clipboard.', 'warning');
    }
  };

  const handleClearLogs = () => {
    clearRuntimeErrorLogs();
    setRuntimeErrors([]);
    onShowToast?.('✓ Log runtime lokal dibersihkan.');
  };

  const handleDownloadBackup = () => {
    try {
      const storageDump: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!key || shouldSkipBackupKey(key)) continue;
        const raw = localStorage.getItem(key);
        if (raw !== null) {
          storageDump[key] = raw;
        }
      }
      const payload = {
        meta: {
          app: 'OmniFlow Hub - PT Cakrawala Halilintar',
          exportedAt: new Date().toISOString(),
          keyCount: Object.keys(storageDump).length,
          coaCount: state.coaAccounts.length,
        },
        storage: storageDump,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `omniflow-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      logMasterAdminAction(
        'BACKUP_JSON_EXPORT',
        `Export backup JSON (${Object.keys(storageDump).length} key operasional).`,
        'info'
      );
      onShowToast?.(`✓ Backup JSON diunduh (${Object.keys(storageDump).length} kunci data).`);
    } catch (err: any) {
      logRuntimeError('Backup Export', err?.message || 'Gagal mengekspor JSON', 'error');
      onShowToast?.('Gagal mengekspor file backup JSON.', 'warning');
    }
  };

  const handleSelectRestoreFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const text = String(ev.target?.result || '');
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          throw new Error('Struktur JSON bukan objek valid.');
        }
        const rawSource =
          parsed.storage && typeof parsed.storage === 'object' && !Array.isArray(parsed.storage)
            ? (parsed.storage as Record<string, unknown>)
            : (parsed as Record<string, unknown>);
        const validEntries: Record<string, string> = {};
        for (const [k, v] of Object.entries(rawSource)) {
          if (shouldSkipBackupKey(k)) continue;
          if (typeof v === 'string') {
            validEntries[k] = v;
          } else if (v !== null && v !== undefined) {
            validEntries[k] = JSON.stringify(v);
          }
        }
        if (Object.keys(validEntries).length === 0) {
          throw new Error('Tidak ditemukan kunci data yang valid di file backup.');
        }
        setPendingRestoreEntries(validEntries);
        setPendingRestoreFileName(file.name);
      } catch (err: any) {
        logRuntimeError('Restore JSON', err?.message || 'File backup tidak valid', 'warning');
        onShowToast?.(`File backup tidak valid: ${err?.message || 'Format salah.'}`, 'warning');
      } finally {
        if (restoreInputRef.current) restoreInputRef.current.value = '';
      }
    };
    reader.readAsText(file);
  };

  const handleConfirmRestore = () => {
    if (!pendingRestoreEntries) return;
    let count = 0;
    for (const [k, v] of Object.entries(pendingRestoreEntries)) {
      localStorage.setItem(k, v);
      count += 1;
    }
    setPendingRestoreEntries(null);
    setPendingRestoreFileName('');
    setStorageInfo(measureLocalStorage());
    logMasterAdminAction(
      'RESTORE_JSON',
      `Restore data dari file backup (${count} kunci dipulihkan).`,
      'warning'
    );
    onShowToast?.(`✓ ${count} kunci data dipulihkan. Memuat ulang aplikasi...`);
    window.setTimeout(() => window.location.reload(), 900);
  };

  const handleConfirmResetCoa = () => {
    dispatch({ type: 'RESET_DEFAULT_COA' });
    setIsResetCoaModalOpen(false);
    logRuntimeError(
      'Reset COA B2B',
      `Bagan Akun di-reset ke ${defaultCoaCount} akun standar B2B (termasuk 6106).`,
      'info'
    );
    logMasterAdminAction(
      'RESET_DEFAULT_COA',
      `Reset COA Standar B2B ke ${defaultCoaCount} akun baku (termasuk 6106).`,
      'warning'
    );
    onShowToast?.(`✓ COA Standar B2B di-reset ke ${defaultCoaCount} akun baku.`);
  };

  // Backend mode statuses
  const localBackendStatus: 'Aktif' | 'Siap' = supabaseServerActive ? 'Siap' : 'Aktif';
  const gasBackendStatus: 'Aktif' | 'Siap' | 'Belum Dikonfigurasi' = !gasConfigured
    ? 'Belum Dikonfigurasi'
    : supabaseServerActive
    ? 'Siap'
    : 'Aktif';
  const supabaseBackendStatus: 'Aktif' | 'Siap' | 'Belum Dikonfigurasi' = supabaseServerActive
    ? 'Aktif'
    : supabaseClientReady
    ? 'Siap'
    : 'Belum Dikonfigurasi';

  const statusBadgeClass = (status: 'Aktif' | 'Siap' | 'Belum Dikonfigurasi') => {
    if (status === 'Aktif') {
      return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 [body.light-theme_&]:border-emerald-300';
    }
    if (status === 'Siap') {
      return 'bg-sky-500/15 text-sky-300 border-sky-500/40 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800 [body.light-theme_&]:border-sky-300';
    }
    return 'bg-slate-700/40 text-slate-300 border-slate-600 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:border-slate-300';
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-2.5 overflow-hidden">
      {/* Row 1: Arsitektur Backend (Local, GAS, Supabase) + API & Uji Fitur Sync */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2 shrink-0">
        {/* Card 1: Local (Browser Storage) */}
        <div className="rounded-2xl p-2.5 border border-slate-700/80 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-sm flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
              <HardDrive className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-700 shrink-0" />
              Local (Browser)
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border ${statusBadgeClass(
                localBackendStatus
              )}`}
            >
              {localBackendStatus}
            </span>
          </div>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-xs sm:text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900 tabular-nums">
              {storageInfo.usedKb} KB{' '}
              <span className="text-[10px] font-semibold text-slate-400 [body.light-theme_&]:text-slate-600">
                / 5 MB
              </span>
            </span>
            <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600">
              {storageInfo.itemCount} keys
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-950 [body.light-theme_&]:bg-slate-200 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all"
              style={{ width: `${Math.max(storageInfo.percent, 5)}%` }}
            />
          </div>
        </div>

        {/* Card 2: GAS (Google Apps Script) */}
        <div className="rounded-2xl p-2.5 border border-slate-700/80 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-sm flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
              <Cloud className="w-3.5 h-3.5 text-amber-400 [body.light-theme_&]:text-amber-700 shrink-0" />
              GAS (Apps Script)
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border truncate ${statusBadgeClass(
                gasBackendStatus
              )}`}
            >
              {gasBackendStatus}
            </span>
          </div>
          <div className="text-xs sm:text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
            {gasConfigured ? 'Webhook Google Sheets' : 'Mode Webhook Nonaktif'}
          </div>
          <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-mono truncate">
            {gasConfigured ? 'URL Apps Script tersimpan' : 'Atur URL di Integrasi Sheets'}
          </div>
        </div>

        {/* Card 3: Supabase (PostgreSQL Cloud) */}
        <div className="rounded-2xl p-2.5 border border-slate-700/80 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-sm flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
              <Database className="w-3.5 h-3.5 text-emerald-400 [body.light-theme_&]:text-emerald-700 shrink-0" />
              Supabase (Cloud DB)
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold border truncate ${statusBadgeClass(
                supabaseBackendStatus
              )}`}
            >
              {supabaseBackendStatus}
            </span>
          </div>
          <div className="text-xs sm:text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
            {supabaseServerActive
              ? 'PostgreSQL Cloud Live'
              : supabaseClientReady
              ? 'Client Ready (Fallback)'
              : 'Fallback Lokal Aktif'}
          </div>
          <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 font-mono truncate">
            Mode server: {healthData?.storageMode || (healthStatus === 'checking' ? 'memeriksa...' : '-')}
          </div>
        </div>

        {/* Card 4: Backend API & Kontrol Uji Fitur Sync */}
        <div className="rounded-2xl p-2.5 border border-slate-700/80 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-sm flex flex-col justify-between gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-slate-300 [body.light-theme_&]:text-slate-700 flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-blue-400 [body.light-theme_&]:text-blue-700 shrink-0" />
              API &amp; Sync
            </span>
            <span className="text-[10px] font-mono font-bold flex items-center gap-1">
              {healthStatus === 'online' ? (
                <span className="text-emerald-400 [body.light-theme_&]:text-emerald-700 flex items-center gap-1">
                  <Wifi className="w-3 h-3" /> {healthLatencyMs ?? 0} ms
                </span>
              ) : healthStatus === 'checking' ? (
                <span className="text-amber-400 [body.light-theme_&]:text-amber-700">Ping...</span>
              ) : (
                <span className="text-rose-400 [body.light-theme_&]:text-rose-700 flex items-center gap-1">
                  <WifiOff className="w-3 h-3" /> Offline
                </span>
              )}
            </span>
          </div>
          <div className="flex items-center justify-between gap-1.5">
            <button
              id="btn-maintenance-recheck"
              type="button"
              disabled={healthStatus === 'checking'}
              onClick={() => void checkConnection(true)}
              className="px-2.5 py-1.5 rounded-xl bg-slate-950 hover:bg-slate-900 border border-slate-600 text-slate-200 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 text-[10.5px] font-bold flex items-center justify-center gap-1 cursor-pointer transition active:scale-95 disabled:opacity-50"
            >
              <RefreshCw
                className={`w-3 h-3 ${healthStatus === 'checking' ? 'animate-spin' : ''}`}
              />
              <span>Cek Ulang</span>
            </button>
            <button
              id="btn-maintenance-test-sync"
              type="button"
              disabled={isSyncTesting}
              onClick={() => void handleRunSyncTest()}
              className="flex-1 px-2.5 py-1.5 rounded-xl pillow force-text-white text-[10.5px] font-black flex items-center justify-center gap-1 cursor-pointer transition active:scale-95 disabled:opacity-60"
            >
              <RefreshCw className={`w-3 h-3 ${isSyncTesting ? 'animate-spin' : ''}`} />
              <span>{isSyncTesting ? 'Menguji...' : 'Uji Fitur Sync'}</span>
            </button>
          </div>
          <div className="flex items-center justify-between text-[9.5px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600 truncate">
            <span>HWID: {hardwareFingerprint}</span>
            <span className="font-bold text-violet-300 [body.light-theme_&]:text-violet-700">
              {healthData?.hasApiKey ? 'AI READY' : 'HEURISTIC'}
            </span>
          </div>
        </div>
      </div>

      {/* Inline Sync Test Result Strip */}
      {syncResult && (
        <div
          className={`shrink-0 rounded-xl px-3 py-1.5 border flex flex-wrap items-center justify-between gap-2 text-[11px] ${
            syncResult.overall === 'success'
              ? 'bg-emerald-500/10 border-emerald-500/40 text-emerald-200 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-300 [body.light-theme_&]:text-emerald-900'
              : syncResult.overall === 'partial'
              ? 'bg-amber-500/10 border-amber-500/40 text-amber-200 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-300 [body.light-theme_&]:text-amber-900'
              : 'bg-rose-500/10 border-rose-500/40 text-rose-200 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:text-rose-900'
          }`}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-black uppercase tracking-wide flex items-center gap-1">
              {syncResult.overall === 'success' ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5" />
              )}
              Uji Sync{' '}
              {syncResult.overall === 'success'
                ? 'Berhasil'
                : syncResult.overall === 'partial'
                ? 'Sebagian'
                : 'Gagal'}
            </span>
            <span className="font-mono text-[10.5px] opacity-90">
              {syncResult.recordCount} record • {syncResult.totalLatencyMs} ms • {syncResult.testedAt}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              {syncResult.probes.map((probe) => (
                <span
                  key={probe.target}
                  title={probe.detail}
                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] font-bold border ${
                    probe.status === 'ok'
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-emerald-400 [body.light-theme_&]:text-emerald-800'
                      : probe.status === 'skip'
                      ? 'bg-slate-700/40 border-slate-600 text-slate-300 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700'
                      : 'bg-rose-500/20 border-rose-500/40 text-rose-200 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-400 [body.light-theme_&]:text-rose-800'
                  }`}
                >
                  {probe.target}: {probe.status === 'ok' ? `OK ${probe.latencyMs}ms` : probe.status === 'skip' ? 'Belum Diatur' : 'GAGAL'}
                </span>
              ))}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSyncResult(null)}
            aria-label="Tutup hasil uji sync"
            className="p-0.5 rounded hover:bg-black/10 [body.light-theme_&]:hover:bg-slate-200 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Row 2: Main 2-column Zero-Scroll Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-2.5 overflow-hidden">
        {/* Left: Mode Maintenance + Utilitas Data & Mode Uji */}
        <div className="lg:col-span-5 min-h-0 flex flex-col gap-2.5 overflow-y-auto custom-scrollbar pr-0.5">
          {/* Sakelar Mode Maintenance */}
          <div
            className={`rounded-2xl p-3 border shadow-sm transition-colors shrink-0 ${
              isMaintenanceMode
                ? 'border-amber-500/60 bg-amber-950/30 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:border-amber-400'
                : 'border-slate-700/80 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300'
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                    isMaintenanceMode
                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-300 [body.light-theme_&]:bg-amber-100 [body.light-theme_&]:text-amber-800 [body.light-theme_&]:border-amber-400'
                      : 'bg-slate-950 border-slate-700 text-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700'
                  }`}
                >
                  <Lock className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-xs sm:text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
                      Mode Maintenance
                    </h3>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-black border ${
                        isMaintenanceMode
                          ? 'bg-amber-500 border-amber-400 text-slate-950'
                          : 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300 [body.light-theme_&]:bg-emerald-100 [body.light-theme_&]:border-emerald-300 [body.light-theme_&]:text-emerald-800'
                      }`}
                    >
                      {isMaintenanceMode ? 'AKTIF' : 'LIVE'}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-400 [body.light-theme_&]:text-slate-600 leading-snug mt-0.5">
                    {isMaintenanceMode
                      ? 'Akses seluruh akun non-superadmin sedang dikunci sementara.'
                      : 'Kunci sementara akses user non-superadmin saat perawatan.'}
                  </p>
                </div>
              </div>

              <button
                id="btn-toggle-maintenance-mode"
                type="button"
                role="switch"
                aria-checked={isMaintenanceMode}
                aria-label="Toggle Mode Maintenance"
                onClick={handleToggleMaintenance}
                className={`w-12 h-7 p-0.5 rounded-full flex items-center transition-colors shrink-0 cursor-pointer border-2 ${
                  isMaintenanceMode
                    ? 'bg-amber-500 border-amber-400 justify-end shadow-[0_0_10px_rgba(245,158,11,0.45)]'
                    : 'bg-slate-950 border-slate-600 [body.light-theme_&]:bg-slate-300 [body.light-theme_&]:border-slate-400 justify-start'
                }`}
              >
                <span className="w-5 h-5 rounded-full bg-white shadow-md ring-1 ring-slate-900/20 [body.light-theme_&]:ring-slate-500/50 block" />
              </button>
            </div>
          </div>

          {/* Utilitas Data, Mode Dummy / Clean & Standar Akuntansi */}
          <div className="rounded-2xl p-3 border border-slate-700/80 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-sm space-y-2 flex-1">
            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-800 [body.light-theme_&]:border-slate-300">
              <div className="flex items-center gap-1.5 min-w-0">
                <Wrench className="w-3.5 h-3.5 text-cyan-400 [body.light-theme_&]:text-cyan-700 shrink-0" />
                <h3 className="text-xs font-black text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
                  Utilitas Data &amp; Mode Uji
                </h3>
              </div>
              <span
                className={`px-2 py-0.5 rounded-full text-[9px] font-mono font-black border shrink-0 ${
                  isZeroState
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:text-emerald-800 [body.light-theme_&]:border-emerald-300'
                    : 'bg-amber-500/15 text-amber-300 border-amber-500/40 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 [body.light-theme_&]:border-amber-300'
                }`}
              >
                {isZeroState ? 'MODE: CLEAN' : 'MODE: DUMMY'}
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              {/* Mode Dummy (Seed Data Uji) */}
              <div className="p-2 rounded-xl bg-slate-950/90 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[11.5px] text-slate-100 [body.light-theme_&]:text-slate-900 flex items-center gap-1">
                    <Sparkles className="w-3 h-3 text-cyan-400 [body.light-theme_&]:text-blue-700 shrink-0" />
                    <span className="truncate">Mode Dummy (Seed Data Uji)</span>
                  </div>
                  <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 leading-tight">
                    Isi sampel armada, SKU, toko &amp; transaksi uji alur.
                  </div>
                </div>
                <button
                  id="btn-maint-seed-dummy"
                  type="button"
                  disabled={isSeedingDummy}
                  onClick={() => void handleSeedDummyMode()}
                  className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white force-text-white font-bold text-[10.5px] flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95 disabled:opacity-60"
                >
                  <Sparkles className={`w-3 h-3 ${isSeedingDummy ? 'animate-spin' : ''}`} />
                  <span>{isSeedingDummy ? 'Mengisi...' : 'Seed Uji'}</span>
                </button>
              </div>

              {/* Mode Clean (Bersihkan Data Uji) */}
              <div className="p-2 rounded-xl bg-slate-950/90 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[11.5px] text-slate-100 [body.light-theme_&]:text-slate-900 flex items-center gap-1">
                    <RotateCcw className="w-3 h-3 text-rose-400 [body.light-theme_&]:text-rose-700 shrink-0" />
                    <span className="truncate">Mode Clean (Bersihkan Data Uji)</span>
                  </div>
                  <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600 leading-tight">
                    Kosongkan transaksi uji (akun, PIN &amp; 24 COA aman).
                  </div>
                </div>
                <button
                  id="btn-maint-clean-mode"
                  type="button"
                  onClick={() => setIsCleanModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white force-text-white font-bold text-[10.5px] flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Mode Clean</span>
                </button>
              </div>

              {/* Backup JSON */}
              <div className="p-2 rounded-xl bg-slate-950/90 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[11.5px] text-slate-100 [body.light-theme_&]:text-slate-900">
                    Backup / Export JSON
                  </div>
                  <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                    Unduh snapshot data ({storageInfo.itemCount} kunci).
                  </div>
                </div>
                <button
                  id="btn-maint-backup-json"
                  type="button"
                  onClick={handleDownloadBackup}
                  className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white force-text-white font-bold text-[10.5px] flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95"
                >
                  <Download className="w-3 h-3" />
                  <span>Export</span>
                </button>
              </div>

              {/* Restore JSON */}
              <div className="p-2 rounded-xl bg-slate-950/90 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[11.5px] text-slate-100 [body.light-theme_&]:text-slate-900">
                    Restore Data (.JSON)
                  </div>
                  <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                    Pulihkan snapshot dari file cadangan JSON.
                  </div>
                </div>
                <button
                  id="btn-maint-restore-json"
                  type="button"
                  onClick={() => restoreInputRef.current?.click()}
                  className="px-2.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white force-text-white font-bold text-[10.5px] flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95"
                >
                  <Upload className="w-3 h-3" />
                  <span>Restore</span>
                </button>
                <input
                  ref={restoreInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleSelectRestoreFile}
                  className="hidden"
                />
              </div>

              {/* Reset COA Standar B2B 24 Akun */}
              <div className="p-2 rounded-xl bg-slate-950/90 border border-slate-700/80 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[11.5px] text-slate-100 [body.light-theme_&]:text-slate-900 flex items-center gap-1">
                    <Layers className="w-3 h-3 text-blue-400 [body.light-theme_&]:text-blue-700 shrink-0" />
                    <span>Reset COA Standar B2B</span>
                  </div>
                  <div className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-600">
                    Aktif: <strong>{state.coaAccounts.length}</strong> • Standar:{' '}
                    <strong>{defaultCoaCount} akun</strong> (incl. 6106).
                  </div>
                </div>
                <button
                  id="btn-maint-reset-coa"
                  type="button"
                  onClick={() => setIsResetCoaModalOpen(true)}
                  className="px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 dark:bg-[#1e293b] dark:hover:bg-[#334155] dark:border-cyan-500/50 dark:text-white font-bold text-[10.5px] flex items-center gap-1 shrink-0 cursor-pointer transition active:scale-95"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>Reset {defaultCoaCount}</span>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Right: Log Error Runtime, Sync & Sistem Terbaru */}
        <div className="lg:col-span-7 min-h-0 flex flex-col rounded-2xl border border-slate-700/80 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-sm overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-300 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <Terminal className="w-4 h-4 text-rose-400 [body.light-theme_&]:text-rose-700 shrink-0" />
              <h3 className="text-xs sm:text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
                Log Sistem, Sync &amp; Error Runtime
              </h3>
              <span className="px-1.5 py-0.5 rounded-full bg-slate-950 border border-slate-700 text-slate-200 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 text-[10px] font-mono font-bold tabular-nums">
                {combinedLogs.length}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                id="btn-maint-copy-logs"
                type="button"
                onClick={handleCopyLogs}
                className="px-2.5 py-1 rounded-lg bg-slate-950 hover:bg-slate-900 border border-slate-600 text-slate-200 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition active:scale-95"
              >
                {copiedLogs ? (
                  <Check className="w-3 h-3 text-emerald-400 [body.light-theme_&]:text-emerald-700" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copiedLogs ? 'Tersalin' : 'Salin Log'}</span>
              </button>
              <button
                id="btn-maint-clear-logs"
                type="button"
                onClick={handleClearLogs}
                className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-rose-300 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:hover:bg-rose-100 [body.light-theme_&]:border-rose-300 [body.light-theme_&]:text-rose-800 text-[11px] font-bold flex items-center gap-1 cursor-pointer transition active:scale-95"
              >
                <Trash2 className="w-3 h-3" />
                <span>Bersihkan Log</span>
              </button>
            </div>
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar divide-y divide-slate-800/70 [body.light-theme_&]:divide-slate-200 text-xs">
            {combinedLogs.length === 0 ? (
              <div className="h-full min-h-[160px] flex flex-col items-center justify-center p-6 text-center text-slate-400 [body.light-theme_&]:text-slate-600 gap-2">
                <CheckCircle2 className="w-7 h-7 text-emerald-400 [body.light-theme_&]:text-emerald-700" />
                <div className="text-xs font-bold text-slate-200 [body.light-theme_&]:text-slate-900">
                  Tidak ada error runtime atau log terbaru
                </div>
                <p className="text-[11px] max-w-xs text-slate-400 [body.light-theme_&]:text-slate-600">
                  Hasil Uji Fitur Sync, perubahan mode data, error JavaScript, dan kegagalan API otomatis tercatat di sini.
                </p>
              </div>
            ) : (
              combinedLogs.map((entry) => (
                <div
                  key={entry.id}
                  className="px-3.5 py-2.5 flex items-start gap-2.5 hover:bg-slate-950/50 [body.light-theme_&]:hover:bg-slate-50 transition-colors"
                >
                  <span
                    className={`mt-0.5 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold uppercase shrink-0 border ${
                      entry.severity === 'error'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/40 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-800 [body.light-theme_&]:border-rose-300'
                        : entry.severity === 'info'
                        ? 'bg-sky-500/15 text-sky-300 border-sky-500/40 [body.light-theme_&]:bg-sky-50 [body.light-theme_&]:text-sky-800 [body.light-theme_&]:border-sky-300'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/40 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 [body.light-theme_&]:border-amber-300'
                    }`}
                  >
                    {entry.severity}
                  </span>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span className="font-mono font-bold text-[11px] text-cyan-300 [body.light-theme_&]:text-blue-700">
                        {entry.module}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-600 tabular-nums">
                        {formatShortTime(entry.timestamp)}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-slate-200 [body.light-theme_&]:text-slate-800 break-words mt-0.5 leading-snug">
                      {entry.message}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Modal Konfirmasi Mode Clean (Bersihkan Data Uji) */}
      {isCleanModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-rose-500/50 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-rose-300 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-300 flex items-center justify-between">
              <div className="flex items-center gap-2 text-rose-400 [body.light-theme_&]:text-rose-700">
                <ShieldAlert className="w-4 h-4" />
                <h3 className="text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900">
                  Konfirmasi Mode Clean (Data Produksi)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsCleanModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-200 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-xs text-slate-300 [body.light-theme_&]:text-slate-700 leading-relaxed space-y-2.5">
              <p>
                Tindakan ini akan <strong className="text-rose-300 [body.light-theme_&]:text-rose-700">mengosongkan seluruh data operasional uji</strong>:
                SKU, pelanggan/toko, armada, karyawan, pesanan, surat jalan, faktur, piutang, kas kecil, log biaya armada, dan penyimpanan IndexedDB operasional.
              </p>
              <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/35 [body.light-theme_&]:bg-emerald-50 [body.light-theme_&]:border-emerald-300 text-emerald-200 [body.light-theme_&]:text-emerald-900">
                <strong>Tetap dipertahankan aman:</strong> Akun login, PIN karyawan, dan{' '}
                <strong>{defaultCoaCount} akun COA standar B2B</strong> (termasuk 6106).
              </div>
            </div>
            <div className="px-4 pb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isCleaningData}
                onClick={() => setIsCleanModalOpen(false)}
                className="py-2 rounded-xl border border-slate-600 bg-[#1e293b]/70 hover:bg-[#334155]/80 text-slate-200 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:text-slate-800 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                id="btn-confirm-clean-mode"
                type="button"
                disabled={isCleaningData}
                onClick={() => void handleConfirmCleanMode()}
                className="py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white force-text-white text-xs font-black cursor-pointer disabled:opacity-60"
              >
                {isCleaningData ? 'Membersihkan...' : 'Ya, Bersihkan Data Uji'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Reset COA 24 Akun */}
      {isResetCoaModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-300 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 [body.light-theme_&]:text-amber-700">
                <AlertTriangle className="w-4 h-4" />
                <h3 className="text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900">
                  Reset COA Standar B2B?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsResetCoaModalOpen(false)}
                className="p-1 text-slate-400 hover:text-slate-200 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-xs text-slate-300 [body.light-theme_&]:text-slate-700 leading-relaxed">
              Bagan Akun (COA) akan dikembalikan ke <strong>{defaultCoaCount} akun standar B2B</strong>{' '}
              (termasuk akun baku <strong>6106 Beban Pajak &amp; Perawatan Armada</strong>). Lanjutkan?
            </div>
            <div className="px-4 pb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setIsResetCoaModalOpen(false)}
                className="py-2 rounded-xl border border-slate-700 bg-[#1e293b]/70 hover:bg-[#334155]/80 text-slate-200 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmResetCoa}
                className="py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white force-text-white text-xs font-black cursor-pointer"
              >
                Ya, Reset {defaultCoaCount} Akun
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Restore JSON */}
      {pendingRestoreEntries && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-300 shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-800 [body.light-theme_&]:border-slate-300 flex items-center justify-between">
              <div className="flex items-center gap-2 text-amber-400 [body.light-theme_&]:text-amber-700">
                <ShieldAlert className="w-4 h-4" />
                <h3 className="text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900">
                  Restore Backup JSON?
                </h3>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPendingRestoreEntries(null);
                  setPendingRestoreFileName('');
                }}
                className="p-1 text-slate-400 hover:text-slate-200 [body.light-theme_&]:text-slate-600 [body.light-theme_&]:hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 text-xs text-slate-300 [body.light-theme_&]:text-slate-700 leading-relaxed space-y-1.5">
              <p>
                File: <strong className="font-mono">{pendingRestoreFileName}</strong>
              </p>
              <p>
                Sebanyak <strong>{Object.keys(pendingRestoreEntries).length} kunci data</strong> akan
                dipulihkan ke browser dan aplikasi akan dimuat ulang otomatis.
              </p>
            </div>
            <div className="px-4 pb-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPendingRestoreEntries(null);
                  setPendingRestoreFileName('');
                }}
                className="py-2 rounded-xl border border-slate-700 bg-[#1e293b]/70 hover:bg-[#334155]/80 text-slate-200 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:text-slate-700 text-xs font-bold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmRestore}
                className="py-2 rounded-xl bg-amber-600 hover:bg-amber-500 text-white force-text-white text-xs font-black cursor-pointer"
              >
                Ya, Restore Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* ===================================================================== */
/* PANEL 2: AI MAINTENANCE (Pulihan AI System Doctor & Bug Analyzer)     */
/* ===================================================================== */
export const AiMaintenancePanel: React.FC<PanelCommonProps> = ({ onShowToast }) => {
  const { state } = useOmniFlow();
  const [isDiagnosing, setIsDiagnosing] = useState(false);
  const [diagnosisResult, setDiagnosisResult] = useState<DiagnosisResult | null>(null);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<
    { sender: 'user' | 'doctor'; text: string; time: string }[]
  >([
    {
      sender: 'doctor',
      text: 'Halo Developer! Saya AI Maintenance (AI System Doctor). Saya siap menganalisis log error terbaru, anomali data/alur (order, jurnal, COA), dan memberikan rekomendasi perbaikan sistem.',
      time: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    },
  ]);

  const computeSnapshot = () => {
    const storage = measureLocalStorage();
    const totalOrders = state.deliveryNotes.length;
    const totalKasirTxs = state.invoices.length;
    const totalCustomers = state.customers.length;
    const uncompletedOrders = state.deliveryNotes.filter(
      (o) => o.deliveryStatus !== 'SELESAI' && o.deliveryStatus !== 'Terkirim'
    ).length;
    const missingIdOrders = state.deliveryNotes.filter((o) => !o || !o.id).length;
    const seenInv = new Set<string>();
    let duplicateInv = 0;
    state.invoices.forEach((inv) => {
      if (!inv?.id || seenInv.has(inv.id)) duplicateInv += 1;
      else seenInv.add(inv.id);
    });
    const errorLogs = getRuntimeErrorLogs().slice(0, 8);
    const auditLogs = getMasterAdminAuditLogs().slice(0, 5);
    return {
      localStorageSizeKb: storage.usedKb,
      totalOrders,
      totalKasirTxs,
      totalCustomers,
      uncompletedOrders,
      orphanRecords: missingIdOrders + duplicateInv,
      lastGasSync: isMaintenanceModeEnabled() ? 'Mode Maintenance Aktif' : 'Live Production',
      errorLogs: [
        ...errorLogs.map((e) => ({ module: e.module, message: e.message, time: e.timestamp })),
        ...auditLogs.map((a) => ({ module: a.action, message: a.details, time: a.timestamp })),
      ].slice(0, 8),
      networkOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
      coaCount: state.coaAccounts.length,
    };
  };

  const handleRunDiagnosis = async () => {
    setIsDiagnosing(true);
    try {
      const payload = computeSnapshot();
      const res = await fetch('/api/ai/system-doctor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        logRuntimeError('AI Maintenance', `Diagnosis HTTP ${res.status}`, 'error');
        onShowToast?.('Gagal menjalankan diagnosis AI Maintenance.', 'warning');
        return;
      }
      const json = await res.json();
      if (json?.success && json?.data) {
        setDiagnosisResult({
          ...json.data,
          source: json.source,
          timestamp: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
        });
        logMasterAdminAction(
          'AI_DIAGNOSIS_RUN',
          `Skor AI Maintenance: ${json.data.overallScore}/100 (${json.data.healthGrade})`,
          'info'
        );
        onShowToast?.('✓ Diagnosis AI Maintenance selesai!');
      } else {
        onShowToast?.('Respon AI Maintenance tidak valid.', 'warning');
      }
    } catch (err: any) {
      logRuntimeError('AI Maintenance', err?.message || 'Error jaringan diagnosis', 'error');
      onShowToast?.('Gagal menghubungi endpoint AI Maintenance.', 'warning');
    } finally {
      setIsDiagnosing(false);
    }
  };

  const handleSendChat = async (preset?: string) => {
    const text = (preset ?? chatInput).trim();
    if (!text || chatLoading) return;
    const nowTime = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
    });
    setMessages((prev) => [...prev, { sender: 'user', text, time: nowTime }]);
    if (!preset) setChatInput('');
    setChatLoading(true);

    try {
      const context = computeSnapshot();
      const res = await fetch('/api/ai/system-doctor/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: text, context }),
      });
      if (res.ok) {
        const data = await res.json();
        setMessages((prev) => [
          ...prev,
          {
            sender: 'doctor',
            text: data?.reply || 'Diagnosis selesai. Sistem terpantau stabil.',
            time: new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            sender: 'doctor',
            text: `Endpoint AI Maintenance merespons HTTP ${res.status}. Periksa koneksi server backend.`,
            time: new Date().toLocaleTimeString('id-ID', {
              hour: '2-digit',
              minute: '2-digit',
            }),
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          sender: 'doctor',
          text: 'Tidak dapat terhubung ke server AI Maintenance. Pastikan server backend berjalan.',
          time: new Date().toLocaleTimeString('id-ID', {
            hour: '2-digit',
            minute: '2-digit',
          }),
        },
      ]);
    } finally {
      setChatLoading(false);
    }
  };

  return (
    <div className="h-full min-h-0 flex flex-col gap-3 overflow-hidden">
      {/* Header Banner */}
      <div className="rounded-2xl p-3.5 border border-cyan-500/35 bg-gradient-to-r from-slate-900 via-slate-900 to-cyan-950/50 [body.light-theme_&]:from-blue-50 [body.light-theme_&]:via-white [body.light-theme_&]:to-cyan-50 [body.light-theme_&]:border-blue-200 flex flex-wrap items-center justify-between gap-2.5 shrink-0 shadow-sm">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl pillow force-text-white flex items-center justify-center shrink-0">
            <Stethoscope className="w-4.5 h-4.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-xs sm:text-sm font-black text-slate-100 [body.light-theme_&]:text-slate-900">
                AI Maintenance &amp; System Doctor
              </h3>
              <span className="px-2 py-0.5 rounded-full text-[9.5px] font-mono font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/35 [body.light-theme_&]:bg-blue-100 [body.light-theme_&]:text-blue-700 [body.light-theme_&]:border-blue-200">
                DIAGNOSTIK AKTIF
              </span>
            </div>
            <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 truncate">
              Analisis otomatis error/log, anomali data transaksi, konsistensi COA ({state.coaAccounts.length} akun), dan rekomendasi perbaikan.
            </p>
          </div>
        </div>

        <button
          id="btn-ai-maintenance-diagnose"
          type="button"
          onClick={() => void handleRunDiagnosis()}
          disabled={isDiagnosing}
          className="px-4 py-2 rounded-xl pillow force-text-white font-black text-xs flex items-center gap-1.5 cursor-pointer transition active:scale-95 disabled:opacity-60 shrink-0"
        >
          <Sparkles className={`w-3.5 h-3.5 ${isDiagnosing ? 'animate-spin' : ''}`} />
          <span>{isDiagnosing ? 'Menganalisis...' : 'Jalankan Diagnosis AI'}</span>
        </button>
      </div>

      {/* Main 2-column Zero-Scroll Workspace */}
      <div className="flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12 gap-3 overflow-hidden">
        {/* Left: Hasil Diagnosis */}
        <div className="lg:col-span-6 min-h-0 flex flex-col rounded-2xl border border-slate-800 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-sm overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-cyan-400 [body.light-theme_&]:text-cyan-600" />
              <h4 className="text-xs font-black text-slate-100 [body.light-theme_&]:text-slate-900">
                Laporan Diagnostik &amp; Temuan Anomali
              </h4>
            </div>
            {diagnosisResult?.timestamp && (
              <span className="text-[10px] font-mono text-slate-400 [body.light-theme_&]:text-slate-500">
                {diagnosisResult.timestamp}
              </span>
            )}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3.5 space-y-3 text-xs">
            {!diagnosisResult ? (
              <div className="h-full min-h-[180px] flex flex-col items-center justify-center text-center gap-2 text-slate-400 [body.light-theme_&]:text-slate-500 p-4">
                <Stethoscope className="w-8 h-8 text-cyan-400/70 [body.light-theme_&]:text-blue-500" />
                <p className="font-bold text-slate-200 [body.light-theme_&]:text-slate-800">
                  Belum ada hasil diagnosis pada sesi ini
                </p>
                <p className="text-[11px] max-w-xs">
                  Klik <strong>Jalankan Diagnosis AI</strong> untuk memeriksa kesehatan penyimpanan, antrean order, duplikasi data, dan log error terbaru.
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-center">
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">Skor</div>
                    <div className="text-lg font-black font-mono text-emerald-400 [body.light-theme_&]:text-emerald-700">
                      {diagnosisResult.overallScore}
                      <span className="text-[10px] text-slate-400">/100</span>
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-center">
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">Grade</div>
                    <div className="text-lg font-black font-mono text-cyan-300 [body.light-theme_&]:text-blue-700">
                      {diagnosisResult.healthGrade}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-center flex flex-col justify-center">
                    <div className="text-[9.5px] font-bold uppercase text-slate-400">Integritas</div>
                    <div className="text-[11px] font-black text-slate-100 [body.light-theme_&]:text-slate-900 truncate">
                      {diagnosisResult.databaseIntegrity}
                    </div>
                  </div>
                </div>

                <div className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 text-[11.5px] text-slate-300 [body.light-theme_&]:text-slate-700 leading-relaxed">
                  {diagnosisResult.recommendationSummary}
                </div>

                <div className="space-y-2">
                  <div className="text-[11px] font-black text-slate-200 [body.light-theme_&]:text-slate-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-400 [body.light-theme_&]:text-amber-600" />
                    <span>Temuan ({diagnosisResult.issuesFound?.length || 0})</span>
                  </div>
                  {(diagnosisResult.issuesFound || []).map((issue, idx) => (
                    <div
                      key={`${issue.title}-${idx}`}
                      className="p-2.5 rounded-xl bg-slate-950/80 border border-slate-800 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-200 space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-100 [body.light-theme_&]:text-slate-900">
                          {issue.title}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase border shrink-0 ${
                            issue.severity === 'critical' || issue.severity === 'high'
                              ? 'bg-rose-500/15 text-rose-300 border-rose-500/35 [body.light-theme_&]:bg-rose-50 [body.light-theme_&]:text-rose-700 [body.light-theme_&]:border-rose-200'
                              : issue.severity === 'medium'
                              ? 'bg-amber-500/15 text-amber-300 border-amber-500/35 [body.light-theme_&]:bg-amber-50 [body.light-theme_&]:text-amber-800 [body.light-theme_&]:border-amber-200'
                              : 'bg-slate-700/40 text-slate-300 border-slate-600 [body.light-theme_&]:bg-slate-200 [body.light-theme_&]:text-slate-700 [body.light-theme_&]:border-slate-300'
                          }`}
                        >
                          {issue.severity}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 [body.light-theme_&]:text-slate-600 leading-snug">
                        {issue.description}
                      </p>
                      <p className="text-[10.5px] text-cyan-300 [body.light-theme_&]:text-blue-700 font-medium">
                        Saran: {issue.action}
                      </p>
                    </div>
                  ))}
                </div>

                {(diagnosisResult.optimizations || []).length > 0 && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-black text-slate-200 [body.light-theme_&]:text-slate-900">
                      Rekomendasi Perbaikan
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-slate-300 [body.light-theme_&]:text-slate-700">
                      {diagnosisResult.optimizations.map((opt, idx) => (
                        <li key={idx}>{opt}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Right: Konsol Tanya Jawab AI Maintenance */}
        <div className="lg:col-span-6 min-h-0 flex flex-col rounded-2xl border border-slate-800 bg-slate-900/90 [body.light-theme_&]:bg-white [body.light-theme_&]:border-slate-200 shadow-sm overflow-hidden">
          <div className="px-3.5 py-2.5 border-b border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-blue-400 [body.light-theme_&]:text-blue-600" />
              <h4 className="text-xs font-black text-slate-100 [body.light-theme_&]:text-slate-900">
                Konsol Tanya Jawab AI Maintenance
              </h4>
            </div>
            <span className="text-[10px] text-slate-400 [body.light-theme_&]:text-slate-500">
              Analisis Log &amp; Alur
            </span>
          </div>

          <div className="px-3 py-2 border-b border-slate-800/70 [body.light-theme_&]:border-slate-200 flex flex-wrap gap-1.5 shrink-0">
            {[
              'Analisis error & log terbaru',
              'Cek anomali order gantung',
              'Rekomendasi backup & restore',
              'Langkah perawatan rutin',
            ].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => void handleSendChat(preset)}
                className="px-2.5 py-1 rounded-full bg-slate-950 hover:bg-slate-900 border border-slate-700 text-slate-300 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:hover:bg-slate-200 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-700 text-[10.5px] font-semibold cursor-pointer transition active:scale-95"
              >
                {preset}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar p-3 space-y-2.5 text-xs">
            {messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${
                  msg.sender === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                <div
                  className={`max-w-[88%] px-3 py-2 rounded-2xl leading-relaxed whitespace-pre-wrap ${
                    msg.sender === 'user'
                      ? 'pillow force-text-white rounded-tr-sm'
                      : 'bg-slate-950 border border-slate-800 text-slate-200 [body.light-theme_&]:bg-slate-100 [body.light-theme_&]:border-slate-200 [body.light-theme_&]:text-slate-800 rounded-tl-sm'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="text-[9.5px] font-mono text-slate-400 [body.light-theme_&]:text-slate-500 mt-0.5 px-1">
                  {msg.time}
                </span>
              </div>
            ))}
            {chatLoading && (
              <div className="flex items-center gap-2 text-cyan-400 [body.light-theme_&]:text-blue-600 text-[11px] font-semibold px-1">
                <Sparkles className="w-3.5 h-3.5 animate-spin" />
                <span>AI Maintenance sedang menganalisis...</span>
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendChat();
            }}
            className="p-2.5 border-t border-slate-800 [body.light-theme_&]:border-slate-200 flex items-center gap-2 shrink-0"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Tanyakan error, anomali data, atau rekomendasi perbaikan..."
              className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-slate-700 text-slate-100 placeholder-slate-500 [body.light-theme_&]:bg-slate-50 [body.light-theme_&]:border-slate-300 [body.light-theme_&]:text-slate-900 text-xs outline-hidden focus:border-blue-500"
            />
            <button
              type="submit"
              disabled={!chatInput.trim() || chatLoading}
              className="px-3.5 py-2 rounded-xl pillow force-text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 active:scale-95 transition"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Kirim</span>
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};

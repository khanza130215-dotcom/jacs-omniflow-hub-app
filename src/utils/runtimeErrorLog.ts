export interface RuntimeErrorEntry {
  id: string;
  timestamp: string;
  module: string;
  message: string;
  severity: 'error' | 'warning' | 'info';
}

const ERROR_LOGS_KEY = 'omniflow_runtime_error_logs_v1';
export const RUNTIME_ERROR_EVENT = 'omniflow_runtime_error_logged';
export const MAINTENANCE_MODE_KEY = 'jacs_maintenance_mode';
export const MAINTENANCE_MODE_EVENT = 'omniflow_maintenance_mode_changed';

const MAX_ERROR_LOGS = 80;
let isCaptureInstalled = false;

export function getRuntimeErrorLogs(): RuntimeErrorEntry[] {
  try {
    const raw = localStorage.getItem(ERROR_LOGS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as RuntimeErrorEntry[]) : [];
  } catch {
    return [];
  }
}

export function logRuntimeError(
  module: string,
  message: string,
  severity: 'error' | 'warning' | 'info' = 'error'
): void {
  try {
    const cleanMsg = (message || 'Unknown runtime error').toString().slice(0, 400);
    const cleanMod = (module || 'App').toString().slice(0, 60);
    const existing = getRuntimeErrorLogs();
    const entry: RuntimeErrorEntry = {
      id: `ERR-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: new Date().toISOString(),
      module: cleanMod,
      message: cleanMsg,
      severity,
    };
    const next = [entry, ...existing].slice(0, MAX_ERROR_LOGS);
    localStorage.setItem(ERROR_LOGS_KEY, JSON.stringify(next));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(RUNTIME_ERROR_EVENT));
    }
  } catch {
    // ignore storage quota errors while logging
  }
}

export function clearRuntimeErrorLogs(): void {
  try {
    localStorage.removeItem(ERROR_LOGS_KEY);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(RUNTIME_ERROR_EVENT));
    }
  } catch {
    // ignore
  }
}

export function isMaintenanceModeEnabled(): boolean {
  try {
    return localStorage.getItem(MAINTENANCE_MODE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setMaintenanceModeEnabled(enabled: boolean): void {
  try {
    localStorage.setItem(MAINTENANCE_MODE_KEY, enabled ? 'true' : 'false');
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(MAINTENANCE_MODE_EVENT));
    }
  } catch {
    // ignore
  }
}

export function installGlobalErrorCapture(): void {
  if (typeof window === 'undefined' || isCaptureInstalled) return;
  isCaptureInstalled = true;

  window.addEventListener('error', (event) => {
    const src = event.filename ? event.filename.split('/').pop() || 'Runtime' : 'Runtime';
    logRuntimeError(src, event.message || 'Uncaught error', 'error');
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg =
      reason instanceof Error
        ? reason.message
        : typeof reason === 'string'
        ? reason
        : 'Unhandled promise rejection';
    logRuntimeError('Promise', msg, 'error');
  });
}

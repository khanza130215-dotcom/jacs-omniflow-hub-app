import { useState, useEffect, useCallback, useRef } from 'react';

export const DEFAULT_IDLE_TIMEOUT_MS = 120_000; // 2 menit
export const SCREENSAVER_STORAGE_KEY = 'jacs_screensaver_timeout';

export type ScreensaverTimeoutOption = '60000' | '120000' | '300000' | 'off';

export const SCREENSAVER_TIMEOUT_OPTIONS: ReadonlyArray<{
  value: ScreensaverTimeoutOption;
  label: string;
}> = [
  { value: '60000', label: '1 Menit' },
  { value: '120000', label: '2 Menit (Default)' },
  { value: '300000', label: '5 Menit' },
  { value: 'off', label: 'Nonaktif' },
];

export function readScreensaverTimeoutOption(): ScreensaverTimeoutOption {
  try {
    const raw = localStorage.getItem(SCREENSAVER_STORAGE_KEY);
    if (raw === '60000' || raw === '120000' || raw === '300000' || raw === 'off') {
      return raw;
    }
  } catch {
    // ignore storage errors
  }
  return '120000';
}

export function saveScreensaverTimeoutOption(option: ScreensaverTimeoutOption): void {
  try {
    localStorage.setItem(SCREENSAVER_STORAGE_KEY, option);
  } catch {
    // ignore storage errors
  }
}

export function parseScreensaverTimeoutMs(option: ScreensaverTimeoutOption): number | null {
  if (option === 'off') return null;
  const parsed = Number(option);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : DEFAULT_IDLE_TIMEOUT_MS;
}

const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'pointerdown',
  'click',
  'keydown',
  'touchstart',
  'wheel',
  'scroll',
] as const;

export interface UseIdleTimerResult {
  isIdle: boolean;
  resetIdle: () => void;
  triggerIdle: () => void;
}

/**
 * Global idle detector hook.
 * Triggers `isIdle = true` after `timeoutMs` of inactivity (default 120000 ms / 2 menit).
 * Pass `null` (or <= 0) to disable auto-trigger while keeping manual `triggerIdle()` available.
 */
export function useIdleTimer(
  timeoutMs: number | null = DEFAULT_IDLE_TIMEOUT_MS
): UseIdleTimerResult {
  const [isIdle, setIsIdle] = useState(false);
  const timerRef = useRef<number | null>(null);
  const isIdleRef = useRef(false);
  const lastResetRef = useRef(0);
  const ignoreActivityUntilRef = useRef(0);

  const isEnabled = typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0;

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleTimer = useCallback(() => {
    clearScheduledTimer();
    if (!isEnabled || timeoutMs === null) return;
    timerRef.current = window.setTimeout(() => {
      isIdleRef.current = true;
      setIsIdle(true);
    }, timeoutMs);
  }, [clearScheduledTimer, isEnabled, timeoutMs]);

  const resetIdle = useCallback(() => {
    ignoreActivityUntilRef.current = 0;
    lastResetRef.current = Date.now();
    if (isIdleRef.current) {
      isIdleRef.current = false;
      setIsIdle(false);
    }
    scheduleTimer();
  }, [scheduleTimer]);

  const triggerIdle = useCallback(() => {
    clearScheduledTimer();
    // Ignore trailing mouseup/pointer/jitter events from the preview button click
    ignoreActivityUntilRef.current = Date.now() + 450;
    isIdleRef.current = true;
    setIsIdle(true);
  }, [clearScheduledTimer]);

  useEffect(() => {
    const handleActivity = () => {
      const now = Date.now();
      if (isIdleRef.current) {
        if (now < ignoreActivityUntilRef.current) return;
        isIdleRef.current = false;
        setIsIdle(false);
        lastResetRef.current = now;
        scheduleTimer();
        return;
      }

      if (!isEnabled) return;
      if (now - lastResetRef.current < 250) return;
      lastResetRef.current = now;
      scheduleTimer();
    };

    lastResetRef.current = Date.now();
    scheduleTimer();

    const listenerOptions: AddEventListenerOptions = { passive: true, capture: true };
    for (const eventName of ACTIVITY_EVENTS) {
      window.addEventListener(eventName, handleActivity, listenerOptions);
    }

    return () => {
      clearScheduledTimer();
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, handleActivity, listenerOptions);
      }
    };
  }, [clearScheduledTimer, isEnabled, scheduleTimer]);

  return { isIdle, resetIdle, triggerIdle };
}

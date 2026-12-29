import { useState, useEffect, useCallback, useRef } from 'react';

const DEFAULT_IDLE_TIMEOUT_MS = 180_000; // 3 menit
const ACTIVITY_EVENTS = [
  'mousemove',
  'mousedown',
  'pointerdown',
  'keydown',
  'touchstart',
  'wheel',
  'scroll',
] as const;

export interface UseIdleTimerResult {
  isIdle: boolean;
  resetIdle: () => void;
}

/**
 * Global idle detector hook.
 * Triggers `isIdle = true` after `timeoutMs` of inactivity (default 180000 ms / 3 menit).
 * Any mouse movement, click, key press, touch, wheel, or scroll resets the timer immediately.
 */
export function useIdleTimer(timeoutMs: number = DEFAULT_IDLE_TIMEOUT_MS): UseIdleTimerResult {
  const [isIdle, setIsIdle] = useState(false);
  const timerRef = useRef<number | null>(null);
  const isIdleRef = useRef(false);
  const lastResetRef = useRef(0);

  const scheduleTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    timerRef.current = window.setTimeout(() => {
      isIdleRef.current = true;
      setIsIdle(true);
    }, timeoutMs);
  }, [timeoutMs]);

  const resetIdle = useCallback(() => {
    lastResetRef.current = Date.now();
    if (isIdleRef.current) {
      isIdleRef.current = false;
      setIsIdle(false);
    }
    scheduleTimer();
  }, [scheduleTimer]);

  useEffect(() => {
    const handleActivity = () => {
      if (isIdleRef.current) {
        isIdleRef.current = false;
        setIsIdle(false);
        lastResetRef.current = Date.now();
        scheduleTimer();
        return;
      }

      const now = Date.now();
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
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      for (const eventName of ACTIVITY_EVENTS) {
        window.removeEventListener(eventName, handleActivity, listenerOptions);
      }
    };
  }, [scheduleTimer]);

  return { isIdle, resetIdle };
}

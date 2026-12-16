'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const REFRESH_MS = 60000;

// Re-loads a screen's data every minute while the browser tab is in view, and once more when
// the person comes back to the tab after being away. `refresh` must load quietly (no "Loading..."
// that wipes the table). `paused` = a dialog or form is open: wait, so nothing jumps under the user.
// `auto: false` gives only the manual Refresh button. If `refresh` throws or returns false, the time is not
// updated and `failed` is set, so the screen never claims fresh data it does not have.
export function useAutoRefresh(refresh, { paused = false, auto = true, intervalMs = REFRESH_MS } = {}) {
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [failed, setFailed] = useState(false);
  const fnRef = useRef(refresh);
  const pausedRef = useRef(paused);
  const busy = useRef(false);
  const lastRun = useRef(0);

  useEffect(() => {
    fnRef.current = refresh;
    pausedRef.current = paused;
  });

  const run = useCallback(async (manual) => {
    if (busy.current || (!manual && pausedRef.current)) return;
    busy.current = true;
    setRefreshing(true);
    try {
      if ((await fnRef.current()) === false) throw new Error('refresh failed');
      setFailed(false);
      setLastUpdated(new Date());
    } catch {
      setFailed(true);
    } finally {
      busy.current = false;
      lastRun.current = Date.now();
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    if (!auto) return undefined;
    lastRun.current = Date.now(); // the screen has just loaded its data itself
    const visible = () => document.visibilityState === 'visible';
    const timer = setInterval(() => { if (visible()) run(false); }, intervalMs);
    const onReturn = () => { if (visible() && Date.now() - lastRun.current >= intervalMs) run(false); };
    document.addEventListener('visibilitychange', onReturn);
    window.addEventListener('focus', onReturn);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onReturn);
      window.removeEventListener('focus', onReturn);
    };
  }, [auto, intervalMs, run]);

  const refreshNow = useCallback(() => run(true), [run]);
  return { refreshNow, refreshing, lastUpdated, failed };
}

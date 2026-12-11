import { useEffect, useState } from 'react';
import type { DashboardQuery, DashboardSnapshot } from '../../../shared/dashboard';

interface State { key: string; snapshot: DashboardSnapshot | null; error: boolean; loading: boolean }
/** Refresh only the read-only projection; selection guards prevent stale-account flashes. */
export function useDashboard(query: DashboardQuery, language: string) {
  const key = `${query.accountId ?? '*'}:${query.range}:${language}`;
  const [state, setState] = useState<State>({ key: '', snapshot: null, loading: true, error: false });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let disposed = false, inFlight = false;
    async function load() {
      if (inFlight) return;
      inFlight = true;
      setState(previous => previous.key === key && previous.snapshot ? { ...previous, error: false } : { key, snapshot: null, loading: true, error: false });
      try {
        const result = await window.desktop.invoke('dashboard:snapshot', query);
        if (!disposed) setState(previous => result.ok ? { key, snapshot: result.value, loading: false, error: false }
          : { key, snapshot: previous.key === key ? previous.snapshot : null, loading: false, error: true });
      } catch {
        if (!disposed) setState(previous => ({ key, snapshot: previous.key === key ? previous.snapshot : null, loading: false, error: true }));
      } finally { inFlight = false; }
    }
    void load();
    const timer = window.setInterval(() => { if (!document.hidden) void load(); }, 30_000);
    const focus = () => { void load(); };
    window.addEventListener('focus', focus);
    return () => { disposed = true; window.clearInterval(timer); window.removeEventListener('focus', focus); };
    // The key deliberately includes every query member and the display language.
  }, [key, revision]);
  return { ...(state.key === key ? state : { snapshot: null, error: false, loading: true }), refresh: () => setRevision(value => value + 1) };
}

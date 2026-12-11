import { create } from 'zustand';
import type { SessionSettings } from '../../shared/archive';

let revision = 0;
interface SessionState {
  settings: SessionSettings | null;
  load: () => Promise<void>;
  apply: (settings: SessionSettings) => void;
}

/** Shared by Settings and the header so a saved schedule takes effect immediately. */
export const useSessionStore = create<SessionState>((set) => ({
  settings: null,
  apply: settings => { revision++; set({ settings }); },
  load: async () => {
    const request = ++revision;
    try {
      const result = await window.desktop.invoke('archive:get-sessions', undefined);
      if (request === revision) set({ settings: result.ok ? result.value : null });
    } catch { if (request === revision) set({ settings: null }); }
  },
}));

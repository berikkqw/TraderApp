import { create } from 'zustand';
import type { AssistantAsk, AssistantConfigure, AssistantError, AssistantState, AssistantWatch } from '../../shared/assistant';

interface CompanionStore {
  state: AssistantState | null; busy: boolean; error: AssistantError | null; open: boolean; configure: boolean; unread: boolean;
  watches: Record<string, AssistantWatch>;
  setWatch(id: string, watch: AssistantWatch | null): void;
  show(configure?: boolean): void; hide(): void;
  load(): Promise<void>; save(input: AssistantConfigure): Promise<boolean>;
  ask(text: string, language: AssistantAsk['language'], kind?: AssistantAsk['kind']): Promise<void>;
  clear(): Promise<void>; cancel(): Promise<void>;
}
export const useAssistant = create<CompanionStore>((set, get) => ({
  state: null, busy: false, error: null, open: false, configure: false, unread: false, watches: {},
  setWatch(id, watch) { set(s => { const watches = { ...s.watches }; if (watch) watches[id] = watch; else delete watches[id]; return { watches }; }); },
  show(configure = false) { set({ open: true, configure, unread: false }); },
  hide() { set({ open: false }); },
  async load() { try { const r = await window.desktop.invoke('assistant:state', undefined); if (r.ok) set({ state: r.value }); else set({ error: r.error }); } catch { set({ error: 'FAILED' }); } },
  async save(input) {
    if (get().busy) return false;
    set({ busy: true, error: null });
    try { const r = await window.desktop.invoke('assistant:configure', input); if (r.ok) { set({ state: r.value }); return true; } set({ error: r.error }); return false; }
    catch { set({ error: 'FAILED' }); return false; } finally { set({ busy: false }); }
  },
  async ask(text, language, kind = 'chat') {
    if (get().busy) return;
    set({ busy: true, ...(kind === 'daily' ? {} : { error: null }) });
    try {
      const last = get().state?.messages.at(-1)?.id;
      const r = await window.desktop.invoke('assistant:ask', { text, language, kind, watches: Object.values(get().watches).slice(0, 4) });
      if (r.ok) {
        const changed = r.value.messages.at(-1)?.id !== last;
        set({ state: r.value, unread: changed ? !get().open : get().unread, ...(changed ? { error: null } : {}) });
      }
      else set({ error: r.error });
    } catch { set({ error: 'FAILED' }); } finally { set({ busy: false }); }
  },
  async clear() { try { const r = await window.desktop.invoke('assistant:clear', undefined); if (r.ok) set({ state: r.value, error: null }); else set({ error: r.error }); } catch { set({ error: 'FAILED' }); } },
  async cancel() { try { const r = await window.desktop.invoke('assistant:cancel', undefined); if (!r.ok) set({ error: r.error }); } catch { set({ error: 'FAILED' }); } },
}));

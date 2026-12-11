import { create } from 'zustand';
import type { StrategyClone, StrategyDetails, StrategyError, StrategyInput, StrategyResult, StrategyRevision, StrategySummary } from '../../shared/strategies';

type Status = 'idle' | 'loading' | 'ready' | 'error';
interface StrategiesState {
  strategies: StrategySummary[];
  selectedId: string | null;
  details: StrategyDetails | null;
  status: Status;
  detailStatus: Status;
  saving: boolean;
  writeError: StrategyError | 'UNKNOWN' | null;
  detailError: StrategyError | 'UNKNOWN' | null;
  load(): Promise<void>;
  select(id: string): Promise<void>;
  clearError(): void;
  save(input: StrategyInput, revision?: StrategyRevision): Promise<boolean>;
  clone(input: StrategyClone): Promise<boolean>;
  remove(revision: StrategyRevision): Promise<boolean>;
}

let listRequest = 0;
let detailRequest = 0;

export const useStrategiesStore = create<StrategiesState>((set, get) => {
  async function write(action: () => Promise<StrategyResult<StrategyDetails | { id: string }>>) {
    if (get().saving) return false;
    set({ saving: true, writeError: null });
    try {
      const result = await action();
      if (!result.ok) { set({ writeError: result.error }); return false; }
      // A completed mutation wins over reads that started before it.
      listRequest++; detailRequest++;
      if ('strategy' in result.value) {
        const details = result.value;
        const { rules: _rules, ...summary } = details.strategy;
        set(state => ({
          strategies: state.strategies.some(item => item.id === summary.id)
            ? state.strategies.map(item => item.id === summary.id ? summary : item)
            : [...state.strategies, summary],
          selectedId: summary.id, details, detailStatus: 'ready', detailError: null, status: 'ready',
        }));
      } else {
        const deletedId = result.value.id;
        const strategies = get().strategies.filter(item => item.id !== deletedId);
        set({ strategies, selectedId: null, details: null, detailStatus: 'idle', detailError: null, status: 'ready' });
        const next = strategies.find(item => !item.isTemplate) ?? strategies[0];
        if (next) await get().select(next.id);
      }
      return true;
    } catch { set({ writeError: 'UNKNOWN' }); return false; }
    finally { set({ saving: false }); }
  }

  return {
    strategies: [], selectedId: null, details: null, status: 'idle', detailStatus: 'idle', saving: false, writeError: null, detailError: null,
    load: async () => {
      if (get().status === 'loading' || get().saving) return;
      const request = ++listRequest;
      set({ status: 'loading' });
      try {
        const strategies = await window.desktop.invoke('strategies:list', undefined);
        if (request !== listRequest) return;
        set({ strategies, status: 'ready' });
        const next = strategies.find(item => item.id === get().selectedId) ?? strategies.find(item => !item.isTemplate) ?? strategies[0];
        if (next) await get().select(next.id);
        else { detailRequest++; set({ selectedId: null, details: null, detailStatus: 'idle', detailError: null }); }
      } catch {
        if (request === listRequest) set({ status: 'error' });
      }
    },
    select: async id => {
      const request = ++detailRequest;
      set({ selectedId: id, details: null, detailStatus: 'loading', detailError: null });
      try {
        const result = await window.desktop.invoke('strategies:get', { id });
        if (request !== detailRequest) return;
        if (result.ok) set({ details: result.value, detailStatus: 'ready' });
        else set({ details: null, detailStatus: 'error', detailError: result.error });
      } catch {
        if (request === detailRequest) set({ details: null, detailStatus: 'error', detailError: 'UNKNOWN' });
      }
    },
    clearError: () => set({ writeError: null }),
    save: (input, revision) => write(() => revision
      ? window.desktop.invoke('strategies:update', { ...input, ...revision })
      : window.desktop.invoke('strategies:create', input)),
    clone: input => write(() => window.desktop.invoke('strategies:clone', input)),
    remove: revision => write(() => window.desktop.invoke('strategies:delete', revision)),
  };
});

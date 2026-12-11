import { create } from 'zustand';
import type { Instrument, InstrumentError, InstrumentSpecUpdate } from '../../shared/instruments';

interface LotCalculatorState {
  instruments: Instrument[];
  status: 'idle' | 'loading' | 'ready' | 'error';
  savingId: string | null;
  load(): Promise<void>;
  save(input: InstrumentSpecUpdate): Promise<InstrumentError | null>;
}

export const useLotCalculatorStore = create<LotCalculatorState>((set, get) => ({
  instruments: [], status: 'idle', savingId: null,
  load: async () => {
    if (get().status === 'loading') return;
    set({ status: 'loading' });
    try {
      const instruments = await window.desktop.invoke('instruments:list', undefined);
      // A list request can finish after a save. Preserve the newer row returned by that save.
      set(state => ({ instruments: instruments.map(item => {
        const current = state.instruments.find(existing => existing.id === item.id);
        return current && current.updatedAt > item.updatedAt ? current : item;
      }), status: 'ready' }));
    } catch { set({ status: 'error' }); }
  },
  save: async input => {
    if (get().savingId !== null) return 'INSTRUMENT_SAVE_FAILED';
    set({ savingId: input.id });
    try {
      const result = await window.desktop.invoke('instruments:update', input);
      if (!result.ok) {
        if (result.error === 'INSTRUMENT_CONFLICT') await get().load();
        return result.error;
      }
      set(state => ({ instruments: state.instruments.map(item => item.id === result.value.id ? result.value : item) }));
      return null;
    } catch { return 'INSTRUMENT_SAVE_FAILED'; }
    finally { set({ savingId: null }); }
  },
}));

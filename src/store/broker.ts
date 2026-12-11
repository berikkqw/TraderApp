import { create } from 'zustand';
import { useAccountsStore } from './accounts';

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
interface BrokerState {
  busy: boolean;
  error: string | null;
  clearError(): void;
  run<T>(action: () => Promise<Result<T>>, onSuccess?: (value: T) => Promise<void>): Promise<T | null>;
}

export const useBrokerStore = create<BrokerState>((set, get) => ({
  busy: false,
  error: null,
  clearError: () => set({ error: null }),
  run: async (action, onSuccess) => {
    if (get().busy || useAccountsStore.getState().saving) return null;
    set({ busy: true, error: null });
    useAccountsStore.setState({ saving: true });
    try {
      const result = await action();
      if (!result.ok) { set({ error: result.error }); return null; }
      if (onSuccess) await onSuccess(result.value);
      return result.value;
    } catch {
      set({ error: 'UNKNOWN' });
      return null;
    } finally {
      useAccountsStore.setState({ saving: false });
      set({ busy: false });
    }
  },
}));

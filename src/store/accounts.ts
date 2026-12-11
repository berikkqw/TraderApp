import { create } from 'zustand';
import type { AccountDetails, AccountInput, AccountsSnapshot, AccountType, CashTransactionInput } from '../../shared/accounts';

type ReadStatus = 'idle' | 'loading' | 'ready' | 'error';
interface AccountsState {
  type: AccountType;
  snapshot: AccountsSnapshot | null;
  details: AccountDetails | null;
  selectedId: string | null;
  status: ReadStatus;
  detailStatus: ReadStatus;
  saving: boolean;
  writeError: boolean;
  load(): Promise<void>;
  refresh(): Promise<void>;
  applyExternalDetails(details: AccountDetails): Promise<void>;
  setType(type: AccountType): void;
  select(id: string): Promise<void>;
  clearWriteError(): void;
  saveAccount(input: AccountInput, id?: string): Promise<boolean>;
  deleteAccount(id: string): Promise<boolean>;
  saveTransaction(input: CashTransactionInput, id?: string): Promise<boolean>;
  deleteTransaction(id: string, accountId: string): Promise<boolean>;
}

let detailRequest = 0;
let refreshing = false;

export const useAccountsStore = create<AccountsState>((set, get) => {
  async function refreshSnapshot() {
    set({ status: 'loading' });
    try {
      const snapshot = await window.desktop.invoke('accounts:list', undefined);
      set({ snapshot, status: 'ready' });
      const state = get();
      const selected = snapshot.accounts.find(account => account.id === state.selectedId && account.type === state.type);
      if (!selected || state.details?.account.id !== selected.id) {
        const next = selected ?? snapshot.accounts.find(account => account.type === state.type);
        if (next) await state.select(next.id);
        else { detailRequest++; set({ selectedId: null, details: null, detailStatus: 'idle' }); }
      }
    } catch {
      // Do not leave stale totals visible after a completed write or a failed refresh.
      detailRequest++;
      set({ snapshot: null, details: null, status: 'error', detailStatus: 'idle' });
    }
  }

  async function write(action: () => Promise<AccountDetails | null>) {
    if (get().saving) return false;
    set({ saving: true, writeError: false });
    try {
      const details = await action();
      detailRequest++;
      if (details) set({ details, selectedId: details.account.id, type: details.account.type, detailStatus: 'ready' });
      else set({ details: null, selectedId: null, detailStatus: 'idle' });
      // A refresh failure is a read error: the persisted write still succeeded.
      await refreshSnapshot();
      set({ saving: false });
      return true;
    } catch {
      set({ saving: false, writeError: true });
      return false;
    }
  }

  return {
    type: 'real', snapshot: null, details: null, selectedId: null,
    status: 'idle', detailStatus: 'idle', saving: false, writeError: false,
    load: async () => { if (get().status !== 'loading') await refreshSnapshot(); },
    refresh: async () => {
      const before = get();
      if (refreshing || before.saving || before.status !== 'ready' || before.detailStatus === 'loading') return;
      refreshing = true;
      const request = detailRequest;
      try {
        const [snapshot, details] = await Promise.all([
          window.desktop.invoke('accounts:list', undefined),
          before.selectedId ? window.desktop.invoke('accounts:get', { id: before.selectedId }) : Promise.resolve(null),
        ]);
        if (request === detailRequest && !get().saving && before.selectedId === get().selectedId) {
          set({ snapshot, details, detailStatus: details ? 'ready' : 'idle' });
        }
      } catch {
        // A background read must not remove the last successful snapshot.
      } finally { refreshing = false; }
    },
    applyExternalDetails: async details => {
      detailRequest++;
      set({ details, selectedId: details.account.id, type: details.account.type, detailStatus: 'ready' });
      await refreshSnapshot();
    },
    setType: type => {
      if (get().saving || type === get().type) return;
      detailRequest++;
      set({ type, selectedId: null, details: null, detailStatus: 'idle' });
      const first = get().snapshot?.accounts.find(account => account.type === type);
      if (first) void get().select(first.id);
    },
    select: async id => {
      const request = ++detailRequest;
      set({ selectedId: id, details: null, detailStatus: 'loading' });
      try {
        const details = await window.desktop.invoke('accounts:get', { id });
        if (request === detailRequest) set({ details, detailStatus: 'ready' });
      } catch {
        if (request === detailRequest) set({ details: null, detailStatus: 'error' });
      }
    },
    clearWriteError: () => set({ writeError: false }),
    saveAccount: (input, id) => write(() => id
      ? window.desktop.invoke('accounts:update', { ...input, id })
      : window.desktop.invoke('accounts:create', input)),
    deleteAccount: id => write(async () => { await window.desktop.invoke('accounts:delete', { id }); return null; }),
    saveTransaction: (input, id) => write(() => id
      ? window.desktop.invoke('transactions:update', { ...input, id })
      : window.desktop.invoke('transactions:create', input)),
    deleteTransaction: (id, accountId) => write(() => window.desktop.invoke('transactions:delete', { id, accountId })),
  };
});

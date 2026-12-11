import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountDetails, AccountInput, AccountsSnapshot } from '../../shared/accounts';
import { useAccountsStore } from './accounts';

const invoke = vi.fn();
const input: AccountInput = { name: 'Main', broker: 'XM', currency: 'USD', type: 'real', startingBalanceMinor: 100_000 };

function details(id: string, name = id): AccountDetails {
  return {
    account: {
      ...input, id, name, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
      depositsMinor: 0, withdrawalsMinor: 0, closedPnlMinor: 0, currentBalanceMinor: 100_000,
      source: 'manual', brokerLogin: null, brokerServer: null, lastSyncedAt: null, syncStatus: 'idle', syncError: null,
      syncIntervalMinutes: 0, brokerBalanceMinor: null, brokerEquityMinor: null, hasCredentials: false, syncWarnings: [],
    },
    transactions: [], equity: [], hasHistory: false, positions: [], needsReviewCount: 0,
  };
}

const firstAccount = details('first');
const secondAccount = details('second');
const snapshot: AccountsSnapshot = {
  accounts: [firstAccount.account, secondAccount.account],
  totals: [{ type: 'real', currency: 'USD', count: 2, startingBalanceMinor: 200_000, depositsMinor: 0, withdrawalsMinor: 0, closedPnlMinor: 0, currentBalanceMinor: 200_000 }],
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  invoke.mockReset();
  vi.stubGlobal('window', { desktop: { invoke } });
  useAccountsStore.setState({
    type: 'real', snapshot: null, details: null, selectedId: null,
    status: 'idle', detailStatus: 'idle', saving: false, writeError: false,
  });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('accounts state', () => {
  it('restores account details after a failed snapshot refresh and retry', async () => {
    useAccountsStore.setState({ snapshot, details: firstAccount, selectedId: 'first', status: 'ready', detailStatus: 'ready' });
    invoke.mockRejectedValueOnce(new Error('Read unavailable'));
    await useAccountsStore.getState().load();
    expect(useAccountsStore.getState()).toMatchObject({ snapshot: null, details: null, status: 'error' });

    invoke.mockResolvedValueOnce(snapshot).mockResolvedValueOnce(firstAccount);
    await useAccountsStore.getState().load();
    expect(invoke).toHaveBeenLastCalledWith('accounts:get', { id: 'first' });
    expect(useAccountsStore.getState()).toMatchObject({ snapshot, details: firstAccount, selectedId: 'first', status: 'ready', detailStatus: 'ready' });
  });

  it.each(['resolve', 'reject'] as const)('ignores an old selection that later %ss', async outcome => {
    const older = deferred<AccountDetails>();
    const newer = deferred<AccountDetails>();
    invoke.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
    const firstRead = useAccountsStore.getState().select('first');
    const secondRead = useAccountsStore.getState().select('second');
    expect(useAccountsStore.getState()).toMatchObject({ selectedId: 'second', details: null, detailStatus: 'loading' });

    newer.resolve(secondAccount);
    await secondRead;
    if (outcome === 'resolve') older.resolve(firstAccount);
    else older.reject(new Error('Old read failed'));
    await firstRead;
    expect(useAccountsStore.getState()).toMatchObject({ selectedId: 'second', details: secondAccount, detailStatus: 'ready' });
  });

  it('reports a successful write even if its following list refresh fails', async () => {
    useAccountsStore.setState({ snapshot, details: firstAccount, selectedId: 'first', status: 'ready', detailStatus: 'ready' });
    const updated = details('first', 'Renamed');
    invoke.mockResolvedValueOnce(updated).mockRejectedValueOnce(new Error('List read failed'));
    const saved = await useAccountsStore.getState().saveAccount({ ...input, name: 'Renamed' }, 'first');

    expect(saved).toBe(true);
    expect(invoke.mock.calls.map(call => call[0])).toEqual(['accounts:update', 'accounts:list']);
    expect(useAccountsStore.getState()).toMatchObject({ saving: false, writeError: false, status: 'error', snapshot: null, details: null });
  });

  it('preserves the displayed persisted account when a write fails', async () => {
    useAccountsStore.setState({ snapshot, details: firstAccount, selectedId: 'first', status: 'ready', detailStatus: 'ready' });
    invoke.mockRejectedValueOnce(new Error('Write unavailable'));
    expect(await useAccountsStore.getState().saveAccount({ ...input, name: 'Unsaved' }, 'first')).toBe(false);
    expect(useAccountsStore.getState()).toMatchObject({ snapshot, details: firstAccount, selectedId: 'first', saving: false, writeError: true });
    expect(invoke).toHaveBeenCalledTimes(1);
  });

  it('allows an ongoing selection read to finish after an unrelated write fails', async () => {
    useAccountsStore.setState({ snapshot, status: 'ready' });
    const pendingRead = deferred<AccountDetails>();
    invoke.mockReturnValueOnce(pendingRead.promise).mockRejectedValueOnce(new Error('Write unavailable'));
    const selecting = useAccountsStore.getState().select('first');
    expect(await useAccountsStore.getState().saveAccount(input)).toBe(false);
    pendingRead.resolve(firstAccount);
    await selecting;
    expect(useAccountsStore.getState()).toMatchObject({ selectedId: 'first', details: firstAccount, detailStatus: 'ready', saving: false, writeError: true });
  });

  it('guards concurrent writes until persistence and refresh both finish', async () => {
    const pendingWrite = deferred<AccountDetails>();
    const pendingRefresh = deferred<AccountsSnapshot>();
    invoke.mockReturnValueOnce(pendingWrite.promise).mockReturnValueOnce(pendingRefresh.promise);
    const saving = useAccountsStore.getState().saveAccount(input);
    expect(await useAccountsStore.getState().saveAccount(input)).toBe(false);
    useAccountsStore.getState().setType('demo');
    expect(useAccountsStore.getState()).toMatchObject({ saving: true, type: 'real' });
    expect(invoke).toHaveBeenCalledTimes(1);

    pendingWrite.resolve(firstAccount);
    await Promise.resolve();
    expect(invoke).toHaveBeenLastCalledWith('accounts:list', undefined);
    expect(await useAccountsStore.getState().deleteAccount('first')).toBe(false);
    pendingRefresh.resolve(snapshot);
    expect(await saving).toBe(true);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(useAccountsStore.getState()).toMatchObject({ saving: false, snapshot, details: firstAccount, selectedId: 'first', status: 'ready' });
  });

  it('performs only one initial load when the page mounts twice', async () => {
    const pending = deferred<AccountsSnapshot>();
    invoke.mockReturnValueOnce(pending.promise).mockResolvedValueOnce(firstAccount);
    const initial = useAccountsStore.getState().load();
    const repeated = useAccountsStore.getState().load();
    expect(invoke).toHaveBeenCalledTimes(1);
    pending.resolve(snapshot);
    await Promise.all([initial, repeated]);
    expect(invoke).toHaveBeenCalledTimes(2);
    expect(useAccountsStore.getState()).toMatchObject({ snapshot, details: firstAccount, selectedId: 'first', status: 'ready', detailStatus: 'ready' });
  });
});

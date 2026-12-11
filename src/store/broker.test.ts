import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountDetails } from '../../shared/accounts';
import { useAccountsStore } from './accounts';
import { useBrokerStore } from './broker';

const invoke = vi.fn();
const details: AccountDetails = {
  account: {
    id: 'connected', name: 'XM Demo', broker: 'XM', currency: 'USD', type: 'demo', startingBalanceMinor: 0,
    createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z',
    source: 'mt5', brokerLogin: '1234', brokerServer: 'XM-Demo', lastSyncedAt: '2026-01-01T00:00:00.000Z',
    syncStatus: 'synced', syncError: null, syncWarnings: [], syncIntervalMinutes: 0,
    brokerBalanceMinor: 100_000, brokerEquityMinor: 102_500, hasCredentials: true,
    depositsMinor: 100_000, withdrawalsMinor: 0, closedPnlMinor: 0, currentBalanceMinor: 100_000,
  },
  transactions: [], equity: [], hasHistory: true, positions: [], needsReviewCount: 0,
};

beforeEach(() => {
  invoke.mockReset();
  vi.stubGlobal('window', { desktop: { invoke } });
  useBrokerStore.setState({ busy: false, error: null });
  useAccountsStore.setState({ type: 'real', snapshot: null, details: null, selectedId: null, status: 'idle', detailStatus: 'idle', saving: false, writeError: false });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('broker action state', () => {
  it('blocks a second broker operation while the first is pending and releases both guards', async () => {
    let finish!: (result: { ok: true; value: number }) => void;
    const first = useBrokerStore.getState().run<number>(() => new Promise(resolve => { finish = resolve; }));
    const other = vi.fn().mockResolvedValue({ ok: true, value: 2 });
    expect(useBrokerStore.getState().busy).toBe(true);
    expect(useAccountsStore.getState().saving).toBe(true);
    expect(await useBrokerStore.getState().run(other)).toBeNull();
    expect(other).not.toHaveBeenCalled();
    finish({ ok: true, value: 1 });
    expect(await first).toBe(1);
    expect(useBrokerStore.getState().busy).toBe(false);
    expect(useAccountsStore.getState().saving).toBe(false);
  });

  it('does not start a broker operation during a manual account write', async () => {
    useAccountsStore.setState({ saving: true });
    const action = vi.fn();
    expect(await useBrokerStore.getState().run(action)).toBeNull();
    expect(action).not.toHaveBeenCalled();
    expect(useAccountsStore.getState().saving).toBe(true);
  });

  it('exposes stable credential-test error codes, supports clearing and a successful retry', async () => {
    const onSuccess = vi.fn();
    await useBrokerStore.getState().run(async () => ({ ok: false, error: 'MT5_AUTH_FAILED' }), onSuccess);
    expect(useBrokerStore.getState()).toMatchObject({ error: 'MT5_AUTH_FAILED', busy: false });
    expect(onSuccess).not.toHaveBeenCalled();
    expect(useAccountsStore.getState().saving).toBe(false);
    useBrokerStore.getState().clearError();
    expect(useBrokerStore.getState().error).toBeNull();
    expect(await useBrokerStore.getState().run(async () => ({ ok: true, value: 'verified' }))).toBe('verified');
    expect(useBrokerStore.getState().error).toBeNull();
  });

  it('refreshes accounts after a successful broker mutation before releasing the write guard', async () => {
    invoke.mockImplementation(async (channel: string) => {
      expect(useAccountsStore.getState().saving).toBe(true);
      if (channel === 'accounts:list') return { accounts: [details.account], totals: [] };
      throw new Error('Unexpected read');
    });
    const result = await useBrokerStore.getState().run(async () => ({ ok: true, value: details }), value => useAccountsStore.getState().applyExternalDetails(value));
    expect(result).toBe(details);
    expect(invoke).toHaveBeenCalledWith('accounts:list', undefined);
    expect(useAccountsStore.getState()).toMatchObject({ details, selectedId: 'connected', type: 'demo', status: 'ready', saving: false });
  });

  it('keeps a successful mutation successful when the following list refresh fails', async () => {
    invoke.mockRejectedValue(new Error('Read unavailable'));
    const result = await useBrokerStore.getState().run(async () => ({ ok: true, value: details }), value => useAccountsStore.getState().applyExternalDetails(value));
    expect(result).toBe(details);
    expect(useBrokerStore.getState()).toMatchObject({ error: null, busy: false });
    expect(useAccountsStore.getState()).toMatchObject({ status: 'error', saving: false });
  });

  it('never exposes raw rejected IPC messages or credentials as an error', async () => {
    const raw = 'ipc exception with a password-shaped value';
    await useBrokerStore.getState().run(async () => { throw new Error(raw); });
    expect(useBrokerStore.getState().error).toBe('UNKNOWN');
    expect(useBrokerStore.getState().busy).toBe(false);
    expect(useAccountsStore.getState().saving).toBe(false);
  });
});

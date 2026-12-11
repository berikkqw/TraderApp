import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StrategyDetails, StrategyInput, StrategyResult, StrategySummary } from '../../shared/strategies';
import { useStrategiesStore } from './strategies';

const invoke = vi.fn();
const revisionTime = '2026-10-13T00:00:00.000Z';
function details(id: string): StrategyDetails {
  return {
    strategy: { id, name: id, description: '', markets: [], timeframes: [], isTemplate: false, templateKey: null, translations: null, ruleCount: 0, requiredRuleCount: 0, createdAt: revisionTime, updatedAt: revisionTime, rules: [] },
    stats: { tradeCount: 0, openTradeCount: 0, wins: 0, losses: 0, breakeven: 0, winRate: null, avgR: null, rSampleCount: 0, profitFactors: [], bestSession: null, missingSessionCount: 0 },
  };
}
const input: StrategyInput = { name: 'New', description: '', markets: [], timeframes: [], rules: [] };

beforeEach(() => {
  invoke.mockReset();
  vi.stubGlobal('window', { desktop: { invoke } });
  useStrategiesStore.setState({ strategies: [], selectedId: null, details: null, status: 'ready', detailStatus: 'idle', saving: false, writeError: null, detailError: null });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('strategy state', () => {
  it('keeps the current selection when an earlier detail request finishes late', async () => {
    let firstFinish!: (result: StrategyResult<StrategyDetails>) => void;
    invoke.mockReturnValueOnce(new Promise(resolve => { firstFinish = resolve; })).mockResolvedValueOnce({ ok: true, value: details('B') });
    const first = useStrategiesStore.getState().select('A');
    await useStrategiesStore.getState().select('B');
    firstFinish({ ok: true, value: details('A') });
    await first;
    expect(useStrategiesStore.getState()).toMatchObject({ selectedId: 'B', details: details('B'), detailStatus: 'ready' });
  });

  it('does not let a stale list response erase a newly created strategy', async () => {
    let finishList!: (strategies: StrategySummary[]) => void;
    invoke.mockImplementation((channel: string) => channel === 'strategies:list'
      ? new Promise(resolve => { finishList = resolve; })
      : Promise.resolve({ ok: true, value: details('new') }));
    const loading = useStrategiesStore.getState().load();
    expect(await useStrategiesStore.getState().save(input)).toBe(true);
    finishList([]);
    await loading;
    expect(useStrategiesStore.getState().strategies.map(item => item.id)).toEqual(['new']);
    expect(useStrategiesStore.getState()).toMatchObject({ selectedId: 'new', details: details('new'), status: 'ready' });
  });

  it('guards concurrent mutations and retains typed conflict errors for the editor', async () => {
    let finish!: (result: StrategyResult<StrategyDetails>) => void;
    invoke.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const first = useStrategiesStore.getState().save(input);
    expect(useStrategiesStore.getState().saving).toBe(true);
    expect(await useStrategiesStore.getState().clone({ id: 'template', expectedUpdatedAt: revisionTime, language: 'kk' })).toBe(false);
    expect(invoke).toHaveBeenCalledTimes(1);
    finish({ ok: false, error: 'STRATEGY_CONFLICT' });
    expect(await first).toBe(false);
    expect(useStrategiesStore.getState()).toMatchObject({ saving: false, writeError: 'STRATEGY_CONFLICT' });
    useStrategiesStore.getState().clearError();
    expect(useStrategiesStore.getState().writeError).toBeNull();
  });

  it('keeps a successful deletion successful if the next strategy cannot be read', async () => {
    useStrategiesStore.setState({ strategies: [details('A').strategy, details('B').strategy], details: details('A'), selectedId: 'A' });
    invoke.mockResolvedValueOnce({ ok: true, value: { id: 'A' } }).mockResolvedValueOnce({ ok: false, error: 'STRATEGY_NOT_FOUND' });
    expect(await useStrategiesStore.getState().remove({ id: 'A', expectedUpdatedAt: revisionTime })).toBe(true);
    expect(useStrategiesStore.getState().strategies.map(item => item.id)).toEqual(['B']);
    expect(useStrategiesStore.getState()).toMatchObject({ selectedId: 'B', detailStatus: 'error', detailError: 'STRATEGY_NOT_FOUND', writeError: null, saving: false });
  });

  it('recovers from a failed detail read and does not expose raw IPC errors', async () => {
    invoke.mockRejectedValueOnce(new Error('Raw IPC exception')).mockResolvedValueOnce({ ok: true, value: details('A') });
    await useStrategiesStore.getState().select('A');
    expect(useStrategiesStore.getState()).toMatchObject({ details: null, detailStatus: 'error', detailError: 'UNKNOWN' });
    await useStrategiesStore.getState().select('A');
    expect(useStrategiesStore.getState()).toMatchObject({ details: details('A'), detailStatus: 'ready', detailError: null });
  });
});

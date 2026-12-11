import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSessionSettings } from '../../../shared/archive.js';
import { AnalysisModelCache, analysisModelKey, type AnalysisModelResult, type AnalysisRunInput, type AnalysisRunResult,
  type AnalysisWorkerRequest, type AnalysisWorkerResponse } from '../../../shared/analysisEngine.js';
import { AnalysisClient, type AnalysisClientState, type AnalysisWorkerLike } from './analysisClient.js';

class FakeWorker implements AnalysisWorkerLike {
  onmessage: AnalysisWorkerLike['onmessage'] = null;
  onerror: AnalysisWorkerLike['onerror'] = null;
  onmessageerror: AnalysisWorkerLike['onmessageerror'] = null;
  requests: AnalysisWorkerRequest[] = [];
  terminate = vi.fn();
  postMessage = vi.fn((request: AnalysisWorkerRequest) => { this.requests.push(structuredClone(request)); });
  emit(response: AnalysisWorkerResponse) { this.onmessage?.({ data: response } as MessageEvent<AnalysisWorkerResponse>); }
}
const input = (): AnalysisRunInput => ({ selection: { provider: 'binance', symbol: 'BTCUSDT', timeframe: 'M1' },
  candles: [{ time: 1000, open: 10, high: 11, low: 9, close: 10, volume: 2 }], sessions: structuredClone(defaultSessionSettings),
  strategies: [{ strategyId: 'first', analyzerId: 'snr' }] });
function model(): AnalysisModelResult {
  return { currentAnalysis: { asOf: 1000, signals: [], overlays: [], score: 0, direction: 'neutral' }, selectedSignal: null,
    stats: null, estimate: null, overallStats: { tradeCount: 0, wins: 0, losses: 0, breakeven: 0, winRate: null, avgR: null,
      totalR: 0, profitFactor: null, profitFactorState: 'noMovement', maxDrawdownR: 0, ambiguousTrades: 0, confidence: 'low' } };
}
function result(request = input()): AnalysisRunResult {
  return { selection: request.selection, asOf: 1000, candleCount: 1, bestStrategyId: null,
    strategies: request.strategies.map(strategy => ({ ...model(), ...strategy, cacheHit: false, error: null })) };
}
function harness(capacity = 24) {
  const workers: FakeWorker[] = [];
  const factory = vi.fn(() => { const worker = new FakeWorker(); workers.push(worker); return worker; });
  const cache = new AnalysisModelCache(capacity);
  const client = new AnalysisClient(factory, cache, 100);
  const states: AnalysisClientState[] = [];
  const notify = vi.fn((state: AnalysisClientState) => states.push(state));
  return { workers, factory, cache, client, states, notify };
}
function progress(worker: FakeWorker, request = input()) {
  const jobId = worker.requests[0].jobId;
  worker.emit({ jobId, type: 'progress', progress: { completed: 1, total: request.strategies.length },
    cached: { key: analysisModelKey(request, request.strategies[0]), model: model() } });
}
function finish(worker: FakeWorker, request = input()) {
  worker.emit({ jobId: worker.requests[0].jobId, type: 'result', result: result(request) });
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('analysis worker lifecycle', () => {
  it('posts the completed input to a module-worker abstraction and reports progress/results', () => {
    const h = harness(), request = input(); h.client.run(request, h.notify);
    expect(h.states[0]).toMatchObject({ result: null, running: true, progress: { completed: 0, total: 1 }, error: null });
    expect(h.workers[0].requests).toEqual([{ jobId: 1, input: request, cached: [] }]);
    progress(h.workers[0]); expect(h.states.at(-1)?.progress.completed).toBe(1);
    finish(h.workers[0]);
    expect(h.states.at(-1)).toMatchObject({ running: false, result: result(), error: null });
    expect(h.workers[0].terminate).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
  });
  it('terminates the preceding CPU-bound job before starting a changed selection', () => {
    const h = harness(); h.client.run(input(), h.notify);
    const changed = input(); changed.selection.symbol = 'ETHUSDT'; h.client.run(changed, h.notify);
    expect(h.workers).toHaveLength(2); expect(h.workers[0].terminate).toHaveBeenCalledOnce();
    expect(h.workers[0].onmessage).toBeNull(); expect(h.workers[1].requests[0].jobId).toBe(2);
    expect(h.states.at(-1)?.result).toBeNull(); expect(h.states.at(-1)?.running).toBe(true);
  });
  it('ignores already-queued late results and cache writes from the old job', () => {
    const h = harness(), first = input(); h.client.run(first, h.notify);
    const late = h.workers[0].onmessage!;
    const changed = input(); changed.selection.timeframe = 'M5'; h.client.run(changed, h.notify);
    const calls = h.notify.mock.calls.length;
    late({ data: { jobId: 1, type: 'result', result: result(first) } } as MessageEvent<AnalysisWorkerResponse>);
    late({ data: { jobId: 1, type: 'progress', progress: { completed: 1, total: 1 },
      cached: { key: analysisModelKey(first, first.strategies[0]), model: model() } } } as MessageEvent<AnalysisWorkerResponse>);
    expect(h.notify).toHaveBeenCalledTimes(calls); expect(h.cache.size).toBe(0);
    finish(h.workers[1], changed); expect(h.states.at(-1)?.result?.selection.timeframe).toBe('M5');
  });
  it('ignores messages with the wrong job ID even from the active worker', () => {
    const h = harness(); h.client.run(input(), h.notify);
    h.workers[0].emit({ jobId: 999, type: 'result', result: result() });
    expect(h.states.at(-1)?.running).toBe(true); expect(h.notify).toHaveBeenCalledOnce();
  });
  it('cancellation stops work, clears results, and ignores queued errors', () => {
    const h = harness(); h.client.run(input(), h.notify);
    const lateError = h.workers[0].onerror!; h.client.cancel();
    expect(h.states.at(-1)).toMatchObject({ result: null, running: false, error: null });
    lateError({ preventDefault: vi.fn() } as unknown as ErrorEvent);
    expect(h.states.at(-1)?.error).toBeNull(); expect(h.workers[0].terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
  it('unmount/dispose does not notify state setters after teardown', () => {
    const h = harness(); h.client.run(input(), h.notify); const late = h.workers[0].onmessage!;
    h.client.dispose(); const calls = h.notify.mock.calls.length;
    late({ data: { jobId: 1, type: 'result', result: result() } } as MessageEvent<AnalysisWorkerResponse>);
    vi.advanceTimersByTime(1000);
    expect(h.notify).toHaveBeenCalledTimes(calls); expect(h.workers[0].terminate).toHaveBeenCalledOnce();
  });
  it('supports setup-cleanup-setup reuse as in React StrictMode', () => {
    const h = harness(); h.client.run(input(), h.notify); h.client.dispose();
    const second = vi.fn(); h.client.run(input(), second); finish(h.workers[1]);
    expect(second).toHaveBeenLastCalledWith(expect.objectContaining({ running: false, result: result() }));
  });
  it('times out a hung worker and releases the timer, permitting a retry', () => {
    const h = harness(); h.client.run(input(), h.notify); vi.advanceTimersByTime(100);
    expect(h.states.at(-1)).toMatchObject({ running: false, error: 'ANALYSIS_TIMEOUT' });
    expect(h.workers[0].terminate).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
    h.client.run(input(), h.notify); finish(h.workers[1]);
    expect(h.states.at(-1)?.error).toBeNull(); expect(h.states.at(-1)?.result).not.toBeNull();
  });
  it('does not time out a successfully completed worker', () => {
    const h = harness(); h.client.run(input(), h.notify); const lateError = h.workers[0].onerror!;
    finish(h.workers[0]); vi.advanceTimersByTime(1000);
    lateError({ preventDefault: vi.fn() } as unknown as ErrorEvent);
    expect(h.states.at(-1)).toMatchObject({ error: null, result: result(), running: false });
  });
  it('reports safe worker startup and postMessage errors', () => {
    const notify = vi.fn();
    new AnalysisClient(() => { throw new Error('unavailable'); }, new AnalysisModelCache(), 100).run(input(), notify);
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ error: 'WORKER_FAILED', running: false }));
    const worker = new FakeWorker(); worker.postMessage.mockImplementation(() => { throw new Error('clone'); });
    new AnalysisClient(() => worker, new AnalysisModelCache(), 100).run(input(), notify);
    expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ error: 'WORKER_FAILED', running: false }));
    expect(worker.terminate).toHaveBeenCalledOnce(); expect(vi.getTimerCount()).toBe(0);
  });
  it('handles worker runtime and message-decoding failures', () => {
    const h = harness(); h.client.run(input(), h.notify);
    h.workers[0].onerror!({ preventDefault: vi.fn() } as unknown as ErrorEvent);
    expect(h.states.at(-1)?.error).toBe('WORKER_FAILED');
    h.client.run(input(), h.notify); h.workers[1].onmessageerror!({} as MessageEvent);
    expect(h.states.at(-1)?.error).toBe('WORKER_FAILED'); expect(vi.getTimerCount()).toBe(0);
  });
  it('shows a safe top-level validation error from the worker', () => {
    const h = harness(); h.client.run(input(), h.notify);
    h.workers[0].emit({ jobId: 1, type: 'error', error: 'VALIDATION_ERROR' });
    expect(h.states.at(-1)).toMatchObject({ running: false, result: null, error: 'VALIDATION_ERROR' });
  });
});

describe('worker cache persistence and invalidation', () => {
  it('persists finished models across job termination and maps the same model to clones', () => {
    const h = harness(), first = input(); h.client.run(first, h.notify); progress(h.workers[0]); finish(h.workers[0]);
    const clone = input(); clone.strategies = [{ strategyId: 'clone', analyzerId: 'snr' }];
    h.client.run(clone, h.notify);
    expect(h.workers[1].requests[0].cached).toEqual([{ key: analysisModelKey(first, first.strategies[0]), model: model() }]);
  });
  it('preserves completed model progress when cancelling a multi-strategy run', () => {
    const h = harness(), first = input(); first.strategies = [...first.strategies, { strategyId: 'second', analyzerId: 'smc' }];
    h.client.run(first, h.notify); progress(h.workers[0], first); h.client.cancel(); h.client.run(first, h.notify);
    expect(h.workers[1].requests[0].cached).toHaveLength(1);
    expect(h.workers[1].requests[0].cached[0].key).toBe(analysisModelKey(first, first.strategies[0]));
  });
  it('supports cache sharing by a new page client after navigation', () => {
    const h = harness(); h.client.run(input(), h.notify); progress(h.workers[0]); h.client.dispose();
    const nextWorker = new FakeWorker(); new AnalysisClient(() => nextWorker, h.cache, 100).run(input(), vi.fn());
    expect(nextWorker.requests[0].cached).toHaveLength(1);
  });
  it('sends each cached model only once even if several strategies are clones', () => {
    const h = harness(); h.client.run(input(), h.notify); progress(h.workers[0]); finish(h.workers[0]);
    const next = input(); next.strategies = [...next.strategies, { strategyId: 'clone', analyzerId: 'snr' }]; h.client.run(next, h.notify);
    expect(h.workers[1].requests[0].cached).toHaveLength(1);
  });
  it('never substitutes data from another instrument, timeframe, options, or corrected candle', () => {
    const h = harness(); h.client.run(input(), h.notify); progress(h.workers[0]); finish(h.workers[0]);
    const variants = [input(), input(), input(), input()];
    variants[0].selection.symbol = 'ETHUSDT'; variants[1].selection.timeframe = 'M5';
    variants[2].strategies = [{ ...variants[2].strategies[0], options: { rr: 3 } }];
    variants[3].candles = [{ ...variants[3].candles[0], volume: 3 }];
    for (const request of variants) {
      h.client.run(request, h.notify); expect(h.workers.at(-1)!.requests[0].cached).toHaveLength(0);
    }
  });
  it('refuses unrelated model keys in progress messages', () => {
    const h = harness(); h.client.run(input(), h.notify);
    h.workers[0].emit({ jobId: 1, type: 'progress', progress: { completed: 1, total: 1 }, cached: { key: 'unrequested', model: model() } });
    expect(h.cache.size).toBe(0);
  });
  it('bounds persistent cache size across a sequence of symbols', () => {
    const h = harness(2);
    for (const symbol of ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']) {
      const request = input(); request.selection.symbol = symbol;
      h.client.run(request, h.notify); progress(h.workers.at(-1)!, request); finish(h.workers.at(-1)!, request);
    }
    expect(h.cache.size).toBe(2); h.client.run(input(), h.notify);
    expect(h.workers.at(-1)!.requests[0].cached).toHaveLength(0);
  });
});

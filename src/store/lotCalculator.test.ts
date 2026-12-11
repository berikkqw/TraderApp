import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Instrument, InstrumentSpecUpdate } from '../../shared/instruments';
import { useLotCalculatorStore } from './lotCalculator';

const invoke = vi.fn();
const oldInstrument: Instrument = {
  id: 'instrument:EURUSD', symbol: 'EURUSD', displayName: 'Euro / US Dollar', assetClass: 'forex',
  contractSize: 100000, pipSize: 0.0001, pipValue: 10, quoteCurrency: 'USD', pipValueCurrency: 'USD',
  minLot: 0.01, lotStep: 0.01, broker: 'XM', brokerSymbol: 'EURUSD', specificationStatus: 'reference',
  sourceUrl: null, specificationNote: '', createdAt: '2026-10-13T00:00:00.000Z', updatedAt: '2026-10-13T00:00:00.000Z',
};
const updatedInstrument: Instrument = { ...oldInstrument, pipValue: 12, specificationStatus: 'verified', updatedAt: '2026-10-13T00:01:00.000Z' };
const update: InstrumentSpecUpdate = { id: oldInstrument.id, expectedUpdatedAt: oldInstrument.updatedAt, contractSize: 100000, pipSize: 0.0001, pipValue: 12, pipValueCurrency: 'USD', minLot: 0.01, lotStep: 0.01 };

beforeEach(() => {
  invoke.mockReset();
  vi.stubGlobal('window', { desktop: { invoke } });
  useLotCalculatorStore.setState({ instruments: [oldInstrument], status: 'ready', savingId: null });
});
afterEach(() => { vi.unstubAllGlobals(); });

describe('calculator instrument state', () => {
  it('keeps a newly saved specification when an older list request finishes afterward', async () => {
    let completeList!: (items: Instrument[]) => void;
    invoke.mockImplementation((channel: string) => channel === 'instruments:list'
      ? new Promise<Instrument[]>(resolve => { completeList = resolve; })
      : Promise.resolve({ ok: true, value: updatedInstrument }));
    const loading = useLotCalculatorStore.getState().load();
    expect(await useLotCalculatorStore.getState().save(update)).toBeNull();
    completeList([oldInstrument]);
    await loading;
    expect(useLotCalculatorStore.getState()).toMatchObject({ instruments: [updatedInstrument], status: 'ready', savingId: null });
  });

  it('reloads the current server revision after a save conflict without replacing it with the stale draft', async () => {
    invoke.mockImplementation(async (channel: string) => channel === 'instruments:update'
      ? { ok: false, error: 'INSTRUMENT_CONFLICT' }
      : [updatedInstrument]);
    expect(await useLotCalculatorStore.getState().save(update)).toBe('INSTRUMENT_CONFLICT');
    expect(invoke).toHaveBeenCalledWith('instruments:list', undefined);
    expect(useLotCalculatorStore.getState().instruments).toEqual([updatedInstrument]);
  });

  it('preserves saved values when IPC rejects and prevents overlapping writes', async () => {
    let reject!: (reason: Error) => void;
    invoke.mockReturnValue(new Promise((_resolve, rejectPromise) => { reject = rejectPromise; }));
    const saving = useLotCalculatorStore.getState().save(update);
    expect(await useLotCalculatorStore.getState().save({ ...update, pipValue: 20 })).toBe('INSTRUMENT_SAVE_FAILED');
    expect(invoke).toHaveBeenCalledTimes(1);
    reject(new Error('Unavailable'));
    expect(await saving).toBe('INSTRUMENT_SAVE_FAILED');
    expect(useLotCalculatorStore.getState()).toMatchObject({ instruments: [oldInstrument], savingId: null });
  });
});

import { describe, expect, it } from 'vitest';
import { EntrySequenceTracker, entryZones, defaultConfirmation } from './entrySequence';
import { H1_M5_STRATEGY_ID } from '../../shared/strategyPresets';

it('preserves a pending confirmation across a server checkpoint',()=>{
 const {tracker,rows,bars,update}=setup();update(9);update(10);
 const restored=EntrySequenceTracker.restore(JSON.parse(JSON.stringify(tracker.checkpoint())));
 const expected=tracker.update(rows,bars.slice(0,11),bars[10].time+60);
 expect(restored.update(rows,bars.slice(0,11),bars[10].time+60)).toEqual(expected);
 expect(restored.update(rows,bars.slice(0,11),bars[10].time+60).events).toEqual([]);
});
import type { Candle } from '../../shared/charts';
import type { StrategyAnalysisResult } from '../../shared/analysisEngine';

function row(sell = false): StrategyAnalysisResult {
  return { strategyId: 's', analyzerId: 'smc', currentAnalysis: {
    asOf: 0, score: 0, direction: sell ? 'bearish' : 'bullish', signals: [],
    overlays: [{ id: 'zone', type: 'zone', kind: sell ? 'fvg_bearish' : 'fvg_bullish', label: 'FVG',
      low: sell ? 100 : 96, high: sell ? 104 : 100, active: true, fromTime: 0, toTime: 0, detectedAt: 0, detectedIndex: 0 }],
  }, selectedSignal: null, stats: null, overallStats: null, estimate: null, cacheHit: false, error: null };
}
const prices = [
  [102, 105, 99, 102], [103, 106, 100, 103], [105, 110, 101, 105],
  [102, 107, 99, 102], [100, 106, 95, 100], [103, 108, 98, 103],
  [104, 107, 99, 104], [103, 106, 100, 103],
  [102, 105, 99, 102], // Touch
  [100, 104, 94, 100], // Sweep the known low at 95
  [101, 112, 100, 110], // Close beyond the known high at 108
];
function candles(sell = false): Candle[] {
  return prices.map(([open, high, low, close], i) => ({
    time: 900 + i * 60, open: sell ? 200 - open : open, high: sell ? 200 - low : high,
    low: sell ? 200 - high : low, close: sell ? 200 - close : close, volume: 1,
  }));
}
function setup(sell = false) {
  const tracker = new EntrySequenceTracker('M15', 'M1');
  const bars = candles(sell), rows = [row(sell)];
  tracker.update(rows, bars.slice(0, 8), bars[7].time + 60);
  const update = (length: number, now = bars[length - 1].time + 60) => tracker.update(rows, bars.slice(0, length), now);
  return { tracker, bars, rows, update };
}
describe('multi-timeframe entry confirmation', () => {
  it.each([false,true])('runs H1 → M5 with the same causal rules, sell=%s', sell => {
    const t = new EntrySequenceTracker('H1','M5');
    const bars = candles(sell).map(c=>({...c,time:3600+(c.time-900)*5}));
    const r = row(sell); r.strategyId=H1_M5_STRATEGY_ID;r.analyzerId='ict';
    const window={enabled:true,startMinute:0,endMinute:1439};
    const sessions={utcOffsetMinutes:0,asia:window,london:window,newYork:window};
    const update=(n:number,now=bars[n-1].time+300)=>t.update([r],bars.slice(0,n),now,sessions);
    expect(update(8).events).toEqual([]);
    expect(update(9).events[0].stage).toBe('zone');
    expect(update(10).events[0].stage).toBe('sweep');
    expect(update(11,bars[10].time+299).events).toEqual([]);
    const ready=update(11);expect(ready.events[0]).toMatchObject({stage:'entry',strategyId:H1_M5_STRATEGY_ID,entry:sell?90:110,stopLoss:sell?106:94,takeProfit:sell?58:142});
    expect(update(11).events).toEqual([]);
    expect(update(11,bars[10].time+300*4).progress[0].stage).toBe('expired');
  });
  it('cannot execute the H1/M5 strategy on a legacy M15/M1 card', () => {
    const {rows,update}=setup();rows[0].strategyId=H1_M5_STRATEGY_ID;rows[0].analyzerId='ict';
    expect(update(9).events).toEqual([]);expect(update(10).events).toEqual([]);expect(update(11).events).toEqual([]);
  });
  it.each(['ict', 'smc'] as const)('only admits zones aligned with confirmed HTF structure: %s', analyzer => {
    const r = row(); r.analyzerId = analyzer;
    expect(entryZones(r, 900)).toHaveLength(1);
    r.currentAnalysis!.direction = 'bearish';
    expect(entryZones(r, 900)).toEqual([]);
    r.currentAnalysis!.direction = 'neutral';
    expect(entryZones(r, 900)).toEqual([]);
  });
  it('cancels a pending sweep when the higher-timeframe direction changes', () => {
    const { rows, update } = setup(); update(9); update(10);
    rows[0].currentAnalysis!.direction = 'bearish';
    const result = update(11);
    expect(result.progress[0].stage).toBe('cancelled');
    expect(result.events).toEqual([]);
  });
  it('does not revive a sweep after missing its stop breach during a model failure', () => {
    const { rows, bars, tracker, update } = setup(); update(9); update(10);
    rows[0].error = 'ANALYSIS_FAILED'; bars[10].low = 93;
    update(11); rows[0].error = null;
    bars.push({time:1560, open:110, high:114, low:109, close:113, volume:1});
    const recovered = tracker.update(rows, bars, 1620);
    expect(recovered.events).toEqual([]);
    expect(recovered.progress[0].stage).toBe('cancelled');
  });
  it('cancels a pending sequence when its source zone is no longer active',()=>{
    const {update,rows}=setup();update(9);
    rows[0].currentAnalysis!.overlays=[];
    expect(update(10).progress[0].stage).toBe('cancelled');
    expect(update(11).events).toEqual([]);
  });
  it('keeps ICT silent outside configured sessions',()=>{
    const {tracker,bars,rows}=setup();rows[0].analyzerId='ict';
    const window={enabled:false,startMinute:0,endMinute:60};
    const result=tracker.update(rows,bars,1560,{utcOffsetMinutes:0,asia:window,london:window,newYork:window});
    expect(result.events).toEqual([]);
  });
  it.each([false, true])('requires touch, sweep and later close break, sell=%s', sell => {
    const { update } = setup(sell);
    expect(update(9).events.map(e => e.stage)).toEqual(['zone']);
    const sweep = update(10);
    expect(sweep.events.map(e => e.stage)).toEqual(['sweep']);
    expect(sweep.progress[0].structure).toBe(sell ? 92 : 108);
    const entry = update(11);
    expect(entry.events.map(e => e.stage)).toEqual(['entry']);
    expect(entry.progress[0]).toMatchObject({ stage: 'entry', entry: sell ? 90 : 110, stopLoss: sell ? 106 : 94, takeProfit: sell ? 58 : 142 });
  });
  it('does not replay a historical sequence at startup', () => {
    const t = new EntrySequenceTracker('M15', 'M1'), bars = candles();
    const result = t.update([row()], bars, 1560);
    expect(result.events).toEqual([]);
    expect(result.progress[0].stage).toBe('waiting');
  });
  it('deduplicates repeated ticks and history responses', () => {
    const { update } = setup();
    expect(update(9).events).toHaveLength(1);
    expect(update(9).events).toEqual([]);
    expect(update(10).events).toHaveLength(1);
    expect(update(10).events).toEqual([]);
  });
  it('ignores an unfinished candle until its close', () => {
    const { update } = setup();
    expect(update(9, 1439).events).toEqual([]);
    expect(update(9, 1440).events[0].stage).toBe('zone');
  });
  it('does not produce a sequence from a single outside candle', () => {
    const { bars, update } = setup();
    Object.assign(bars[8], { low: 94, high: 112, close: 110 });
    expect(update(9).events.map(e => e.stage)).toEqual(['zone']);
    expect(update(9).progress[0].entry).toBeUndefined();
  });
  it('requires sweep and break on distinct candles', () => {
    const { bars, update } = setup(); update(9);
    Object.assign(bars[9], { low: 94, high: 112, close: 110 });
    expect(update(10).progress[0].stage).toBe('zone');
  });
  it('does not confuse a wick through structure with a closing break', () => {
    const { bars, update } = setup(); update(9); update(10);
    bars[10].close = 107;
    expect(update(11).progress[0].stage).toBe('sweep');
  });
  it('requires a sweep before a structural break', () => {
    const { bars, update } = setup(); update(9);
    bars[9].low = 98;
    update(10);
    expect(update(11).progress[0].stage).toBe('zone');
  });
  it('cancels a close through the far side of the zone', () => {
    const { bars, update } = setup(); update(9);
    bars[9].close = 94;
    expect(update(10).progress[0].stage).toBe('cancelled');
  });
  it('cancels a broken sweep extreme before the structure confirmation', () => {
    const { bars, update } = setup(); update(9); update(10);
    bars[10].low = 93;
    expect(update(11).progress[0].stage).toBe('cancelled');
    expect(update(11).events).toEqual([]);
  });
  it('cancels on a missing bar instead of guessing ordering', () => {
    const { tracker, bars, rows, update } = setup(); update(9);
    expect(tracker.update(rows, [...bars.slice(0, 9), bars[10]], 1560).progress[0].stage).toBe('cancelled');
  });
  it('expires waiting after 24 lower timeframe candles', () => {
    const { update } = setup(); update(9);
    expect(update(9, 1380 + 25 * 60).progress[0].stage).toBe('expired');
  });
  it('expires the entry reference after three complete subsequent candles', () => {
    const { update } = setup(); update(9); update(10); update(11);
    expect(update(11, 1500 + 4 * 60).progress[0].stage).toBe('expired');
  });
  it('does not announce recovered old events', () => {
    const { update } = setup();
    expect(update(11, 1700).events).toEqual([]);
  });
  it('updates recovered sequence but sounds only the latest fresh stage', () => {
    const { update } = setup();
    expect(update(11).events.map(e => e.stage)).toEqual(['entry']);
  });
  it('cannot use a higher timeframe snapshot before that candle closes', () => {
    const { rows, update } = setup();
    rows[0].currentAnalysis!.asOf = 900;
    // Change geometry so this is a NEW zone, not previously observed knowledge.
    rows[0].currentAnalysis!.overlays[0].id = 'new-zone';
    expect(update(9).events).toEqual([]);
  });
  it('ignores pivots whose right-side confirmation is not yet known', () => {
    const { bars, update } = setup(); update(9);
    bars[7].low = 96; // Right-side evidence would only complete on sweep candle.
    bars[9].low = 95.5; // Does not sweep the previously confirmed 95.
    expect(update(10).progress[0].stage).toBe('zone');
  });
  it('removes progress when a strategy is unbound', () => {
    const { tracker, bars } = setup();
    expect(tracker.update([], bars, 1560).progress).toEqual([]);
  });
  it('rejects malformed candles instead of issuing alerts', () => {
    const { bars, update } = setup();
    bars[8].close = NaN;
    expect(() => update(9)).toThrow('VALIDATION_ERROR');
  });
  it('rejects equal or higher confirmation timeframes and invalid RR', () => {
    expect(() => new EntrySequenceTracker('M1', 'M1')).toThrow();
    expect(() => new EntrySequenceTracker('M5', 'M15')).toThrow();
    expect(() => new EntrySequenceTracker('M15', 'M1', NaN)).toThrow();
    expect(defaultConfirmation.M1).toBeNull();
  });
  it('does not continue confirmation when the model fails', () => {
    const { rows, update } = setup(); update(9); update(10);
    rows[0].error = 'ANALYSIS_FAILED';
    expect(update(11).events).toEqual([]);
    expect(update(11).progress[0].stage).toBe('cancelled');
  });
  it('does not reuse known geometry from an unfinished higher timeframe snapshot', () => {
    const { rows, update } = setup();
    rows[0].currentAnalysis!.asOf = 900;
    expect(update(9).events).toEqual([]);
  });
  it('does not revive a used zone after invalidation', () => {
    const { bars, update } = setup(); update(9);
    bars[9].close = 94; update(10);
    expect(update(11).progress[0].stage).toBe('cancelled');
  });
  it('only extracts directional active trading zones, excluding session/range shading', () => {
    const r = row(), zone = r.currentAnalysis!.overlays[0];
    if (zone.type !== 'zone') throw new Error('Fixture must be a zone');
    r.currentAnalysis!.overlays = [
      zone, { ...zone, id: 'premium', kind: 'premium' }, { ...zone, id: 'session', kind: 'killzone_london' },
      { ...zone, id: 'inactive', type: 'zone', low: 96, high: 100, active: false },
    ];
    expect(entryZones(r, 900).map(z => z.id)).toEqual(['zone']);
  });
  it('uses confirmed SNR support/resistance as exact levels', () => {
    const r = row(); r.analyzerId = 'snr';
    r.currentAnalysis!.overlays = [{ id: 'support', type: 'level', kind: 'support', price: 100, touches: 2,
      active: true, label: 'Support', fromTime: 0, toTime: 0, detectedAt: 0, detectedIndex: 0 }];
    expect(entryZones(r, 900)).toEqual([{ id: 'support', low: 100, high: 100, direction: 'buy', knownAt: 900 }]);
  });
});

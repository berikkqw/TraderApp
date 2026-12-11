import { it, expect } from 'vitest';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ictAnalyzer } from '../src/domain/analyzers/smc';
import type { Candle } from '../shared/charts';

it('exports reference M15 zones from the actual TraderApp analyzer for native MQL5 parity tests', () => {
  const lines: string[] = []; const coverage = new Set<number>();
  for (let seed = 1; seed <= 24; seed++) {
    let random = seed, price = 100;
    const next = () => { random = (Math.imul(random, 1664525) + 1013904223) >>> 0; return random / 4294967296; };
    const candles: Candle[] = Array.from({ length: 160 }, (_, i) => {
      const open = price + (next() - 0.5) * 4;
      const close = open + (next() - 0.5) * 6; price = close;
      return { time: 1800000000 + i * 900, open, close, high: Math.max(open, close) + next(), low: Math.min(open, close) - next(), volume: 1 };
    });
    const result = ictAnalyzer.analyze(candles, { requireKillzone: false });
    const side = result.direction === 'bullish' ? 1 : result.direction === 'bearish' ? -1 : 0;
    const zones = result.overlays.flatMap(o => {
      if (o.type !== 'zone' || !o.active || !/^(fvg|ifvg|order_block)_(bullish|bearish)$/.test(o.kind)) return [];
      const zside = o.kind.endsWith('bullish') ? 1 : -1;
      if (zside !== side) return [];
      const kind = o.kind.startsWith('ifvg') ? 3 : o.kind.startsWith('fvg') ? 1 : 2; coverage.add(kind);
      return [{ id: o.id, side: zside, kind, low: o.low, high: o.high }];
    });
    lines.push(['case', candles.length, side, zones.length].join(';'));
    for (const c of candles) lines.push(['rate', c.time, c.open, c.high, c.low, c.close].join(';'));
    for (const z of zones) lines.push(['zone', z.id, z.side, z.kind, z.low, z.high].join(';'));
  }
  expect([...coverage].sort()).toEqual([1, 2, 3]);
  const out = path.resolve('.artifacts/mt5'); mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'strategy-fixtures.csv'), lines.join('\r\n') + '\r\n');
});

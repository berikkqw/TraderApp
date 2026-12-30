import { useCallback, useEffect, useRef, useState } from 'react';
import type { Candle, ChartTimeframe } from '../../../shared/charts';

/** Joins two sorted candle lists; the newer one wins where they overlap. */
export function mergeCandles(old: Candle[], fresh: Candle[]): Candle[] {
  if (!fresh.length) return old; if (!old.length) return fresh;
  const from = fresh[0]!.time, to = fresh[fresh.length - 1]!.time;
  let a = old.length; while (a > 0 && old[a - 1]!.time >= from) a--;
  let b = a; while (b < old.length && old[b]!.time <= to) b++;
  return [...old.slice(0, a), ...fresh, ...old.slice(b)];
}
const FIRST = 2000, LIVE = 60;

/** Live MT5 candles plus as much history as the terminal has, loaded while the user scrolls left. */
export function useCandles(symbol: string, timeframe: ChartTimeframe) {
  const key = `${symbol}:${timeframe}`;
  const [state, setState] = useState<{ key: string; candles: Candle[]; name: string }>({ key, candles: [], name: '' });
  const [error, setError] = useState<string | null>(null), [older, setOlder] = useState<'idle' | 'loading' | 'end'>('idle');
  const keyRef = useRef(key); keyRef.current = key;
  const data = useRef<Candle[]>([]), busy = useRef(false), endAt = useRef(0);
  const put = useCallback((k: string, candles: Candle[], name: string) => { data.current = candles; setState({ key: k, candles, name }); }, []);

  useEffect(() => {
    let alive = true, polling = false; data.current = []; endAt.current = 0; setError(null); setOlder('idle'); setState({ key, candles: [], name: '' });
    const ask = async (bars: number) => window.desktop.invoke('mt5:candles', { symbol, timeframe, bars });
    const tick = async () => {
      if (polling) return; polling = true;
      try {
        const have = data.current, r = await ask(have.length ? LIVE : FIRST);
        if (!alive) return;
        if (!r.ok) { setError(r.error); return; }
        let fresh = r.value.candles;
        // The computer slept or MT5 was closed: fill the hole instead of drawing over it.
        if (have.length && fresh.length && fresh[0]!.time > have[have.length - 1]!.time) { const all = await ask(FIRST); if (!alive) return; if (all.ok) { fresh = all.value.candles; if (fresh.length && fresh[0]!.time > have[have.length - 1]!.time) { setError(null); put(key, fresh, all.value.symbol); return; } } }
        setError(null);
        if (fresh.length) put(key, mergeCandles(data.current, fresh), r.value.symbol);
      } catch { if (alive) setError('MT5_BRIDGE_ERROR'); } finally { polling = false; }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), timeframe === 'M1' || timeframe === 'M5' ? 1000 : 2000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [key, symbol, timeframe, put]);

  const loadOlder = useCallback(() => {
    const k = keyRef.current, first = data.current[0];
    if (busy.current || !first || Date.now() < endAt.current) return;
    busy.current = true; setOlder('loading');
    void window.desktop.invoke('mt5:candles', { symbol, timeframe, before: first.time }).then(r => {
      if (keyRef.current !== k) return;
      const list = r.ok ? r.value.candles.filter(c => c.time < first.time) : [];
      // MT5 may still be downloading history from the broker, so "the end" is checked again later.
      if (!list.length) { endAt.current = Date.now() + 20_000; setOlder('end'); return; }
      const now = data.current; setOlder('idle'); put(k, [...list, ...now], r.ok ? r.value.symbol : symbol);
    }).catch(() => { endAt.current = Date.now() + 20_000; if (keyRef.current === k) setOlder('idle'); }).finally(() => { busy.current = false; });
  }, [symbol, timeframe, put]);

  const current = state.key === key;
  return { candles: current ? state.candles : [], name: current ? state.name : '', error, older, loadOlder };
}

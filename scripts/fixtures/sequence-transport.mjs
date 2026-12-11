import { installChartTransport } from './chart-transport.mjs';

/** Fully synthetic HTF FVG + LTF touch, sweep, break; no external network. */
export function installSequenceTransport({h1=false}={}) {
  installChartTransport();
  const lowerStep=h1?300:60, lowerInterval=h1?'5m':'1m';
  const base = Math.floor(Date.now() / (lowerStep*1000)) * lowerStep;
  const higherStep=h1?3600:900;
  const higherBase = Math.floor(base / higherStep) * higherStep;
  // A confirmed swing high at 99, followed by a CLOSED bullish BOS at 100.
  // Rising candles alone are not a confirmed higher-timeframe bias.
  const higher = [[88,91,86,90], [90,95,88,94], [94,99,90,96],
    [90, 92, 88, 90], [90, 94, 89, 92], [92, 95, 90, 93],
    [93, 97, 92, 96], [96, 102, 94, 100], [102, 108, 100, 106]];
  const lower = [[102, 105, 99, 102], [103, 106, 100, 103], [105, 110, 101, 105],
    [102, 107, 99, 102], [100, 106, 95, 100], [103, 108, 98, 103],
    [104, 107, 99, 104], [103, 106, 100, 103]];
  const next = [[102, 105, 99, 102], [100, 104, 94, 100], [101, 112, 100, 110]];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const url = new URL(String(input));
    if (url.pathname !== '/api/v3/klines') return originalFetch(input, options);
    const htf = url.searchParams.get('interval') === (h1?'1h':'15m');
    const step = ({'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400})[url.searchParams.get('interval')];
    const pattern = htf ? higher : lower;
    const end = htf ? higherBase : Math.floor(base / step) * step;
    return new Response(JSON.stringify(pattern.map((p, i) => {
      const time = end - (pattern.length - i) * step;
      return [time * 1000, ...p.map(String), '123', (time + step) * 1000 - 1, '123', 10, '5', '10', '0'];
    })));
  };
  const Socket = globalThis.WebSocket;
  globalThis.WebSocket = class extends Socket {
    tick() {
      const interval = this.url.split('@kline_')[1];
      const step = ({'1m':60,'5m':300,'15m':900,'1h':3600,'4h':14400})[interval];
      const time = Math.floor(base / step) * step;
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({
        e: 'kline', s: 'BTCUSDT', k: { t: time * 1000, s: 'BTCUSDT', i: interval,
          o: '102', h: '108', l: '100', c: '106', v: '123', x: false },
      }) }));
    }
  };
  globalThis.__sequenceSmoke = {
    base,
    emit(index, closed = true) {
      const [o, h, l, c] = next[index];
      for (const socket of globalThis.__chartSmoke.sockets) {
        if (socket.readyState !== 1 || !socket.url.endsWith('@kline_'+lowerInterval)) continue;
        socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({
          e: 'kline', s: 'BTCUSDT', k: { t: (base + index * lowerStep) * 1000, s: 'BTCUSDT', i: lowerInterval, o: String(o),
            h: String(h), l: String(l), c: String(c), v: '123', x: closed },
        }) }));
      }
    },
  };
}

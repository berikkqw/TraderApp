import { installChartTransport } from './chart-transport.mjs';

/** Synthetic repeating BOS with completed target outcomes; never real market data. */
export function installAnalysisTransport() {
  installChartTransport();
  const state = globalThis.__chartSmoke;
  const intervals = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
  const anchors = new Map();
  const pattern = [[100, 102, 98, 100], [100, 105, 99, 103], [101, 102, 96, 97], [99, 103, 98, 101],
    [101, 104, 99, 102], [103, 109, 102, 108], [108, 133, 107, 132], [100, 102, 98, 100]];
  const anchor = step => {
    if (!anchors.has(step)) anchors.set(step, Math.floor(Date.now() / 1000 / step) * step);
    return anchors.get(step);
  };
  function prices(symbol, time, step) {
    const slot = ((Math.round((time - (anchor(step) - step)) / step) + 5) % 8 + 8) % 8;
    const factor = symbol === 'BTCUSDT' ? 500 : symbol === 'ETHUSDT' ? 20 : 1;
    const [open, high, low, close] = pattern[slot].map(value => value * factor);
    return { open, high, low, close };
  }
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, options) => {
    const response = await originalFetch(input, options);
    const url = new URL(String(input));
    if (!response.ok || url.pathname !== '/api/v3/klines') return response;
    const rows = await response.json(), step = intervals[url.searchParams.get('interval')], symbol = url.searchParams.get('symbol');
    return new Response(JSON.stringify(rows.map(row => {
      const p = prices(symbol, row[0] / 1000, step);
      return [row[0], String(p.open), String(p.high), String(p.low), String(p.close), ...row.slice(5)];
    })));
  };
  const ChartSocket = globalThis.WebSocket;
  globalThis.WebSocket = class AnalysisSocket extends ChartSocket {
    tick(_next = false, closed = false, mutation = 0) {
      const match = /\/ws\/([a-z0-9]+)@kline_([a-z0-9]+)/.exec(this.url);
      const symbol = match[1].toUpperCase(), interval = match[2], step = intervals[interval];
      const time = anchor(step), p = prices(symbol, time, step);
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ e: 'kline', s: symbol, k: {
        t: time * 1000, T: (time + step) * 1000 - 1, s: symbol, i: interval,
        o: String(p.open), h: String(p.high + mutation), l: String(p.low), c: String(p.close), v: String(123.45 + mutation), x: closed,
      } }) }));
    }
  };
  state.formingTick = () => { for (const socket of state.sockets) if (socket.readyState === 1) socket.tick(false, false, 1); };
  state.closeCurrent = () => { for (const socket of state.sockets) if (socket.readyState === 1) socket.tick(false, true); };
  // Advance eight synthetic closed bars to the next BOS for background-alert tests.
  state.nextClosedBos = () => {
    let lastTime = 0;
    for (const socket of state.sockets) {
      if (socket.readyState !== 1) continue;
      const match = /\/ws\/([a-z0-9]+)@kline_([a-z0-9]+)/.exec(socket.url);
      const symbol = match[1].toUpperCase(), interval = match[2], step = intervals[interval];
      for (let i = 0; i < 8; i++) {
        const time = anchor(step) + i * step, p = prices(symbol, time, step);
        socket.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ e: 'kline', s: symbol, k: {
          t: time * 1000, s: symbol, i: interval, o: String(p.open), h: String(p.high),
          l: String(p.low), c: String(p.close), v: '123', x: true,
        } }) }));
        lastTime = Math.max(lastTime, time);
      }
    }
    return lastTime;
  };
}

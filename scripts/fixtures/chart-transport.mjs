// Deterministic public-market transport for the isolated desktop smoke only.
// Loaded by its temporary bootstrap before the real Electron main module.
export function installChartTransport() {
  const intervals = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '4h': 14400, '1d': 86400 };
  const symbols = ['BTCUSDT', 'ETHUSDT', 'SOLUSDT'];
  const state = {
    sockets: [], historyRequests: [], symbolRequests: 0, networkDown: false, historyFails: false,
    closeAll() { for (const socket of [...this.sockets]) if (socket.readyState === 1) socket.close(); },
    tickNext() { for (const socket of this.sockets) if (socket.readyState === 1) socket.tick(true); },
    activeCount() { return this.sockets.filter(socket => socket.readyState < 2).length; },
  };
  globalThis.__chartSmoke = state;
  function prices(symbol, time, step) {
    const base = symbol === 'BTCUSDT' ? 60000 : symbol === 'ETHUSDT' ? 2500 : 150;
    const unit = base / 1000;
    const wave = Math.sin(time / step / 12) * unit * 5;
    const open = base + wave;
    const close = open + Math.cos(time / step / 3) * unit;
    return Object.fromEntries(Object.entries({ open, close, high: Math.max(open, close) + unit, low: Math.min(open, close) - unit }).map(([name, value]) => [name, Number(value.toFixed(2))]));
  }
  globalThis.fetch = async (input, options) => {
    if (options?.signal?.aborted) throw new Error('Aborted');
    if (state.networkDown) throw new Error('Synthetic offline transport');
    const url = new URL(String(input));
    if (url.origin !== 'https://data-api.binance.vision' || options?.method && options.method !== 'GET') throw new Error('Unexpected network request in chart smoke');
    if (url.pathname === '/api/v3/exchangeInfo') {
      state.symbolRequests++;
      return new Response(JSON.stringify({ timezone: 'UTC', symbols: symbols.map(symbol => ({ symbol, status: 'TRADING', isSpotTradingAllowed: true, baseAsset: symbol.slice(0, -4), quoteAsset: 'USDT', permissions: ['SPOT'], filters: [] })) }));
    }
    if (url.pathname !== '/api/v3/klines') throw new Error('Unexpected endpoint in chart smoke');
    state.historyRequests.push(Object.fromEntries(url.searchParams));
    if (state.historyFails) return new Response('{}', { status: 503 });
    const step = intervals[url.searchParams.get('interval')];
    const symbol = url.searchParams.get('symbol');
    if (!step || !symbols.includes(symbol)) return new Response('{}', { status: 400 });
    const from = Math.ceil(Number(url.searchParams.get('startTime')) / 1000 / step) * step;
    const to = Math.min(Math.floor(Number(url.searchParams.get('endTime')) / 1000), Math.floor(Date.now() / 1000));
    const limit = Number(url.searchParams.get('limit') ?? 500);
    const rows = [];
    for (let time = from; time <= to && rows.length < limit; time += step) {
      const p = prices(symbol, time, step);
      rows.push([time * 1000, String(p.open), String(p.high), String(p.low), String(p.close), '123.45', (time + step) * 1000 - 1, '12345', 10, '5', '10', '0']);
    }
    return new Response(JSON.stringify(rows));
  };
  globalThis.WebSocket = class ChartSocket extends EventTarget {
    static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
    readyState = 0; timer; url;
    constructor(url) {
      super(); this.url = String(url); state.sockets.push(this);
      this.timer = setTimeout(() => {
        if (this.readyState !== 0) return;
        if (state.networkDown) { this.dispatchEvent(new Event('error')); this.close(); return; }
        this.readyState = 1; this.dispatchEvent(new Event('open')); this.tick();
      }, 15);
    }
    dispatchEvent(event) {
      const result = super.dispatchEvent(event);
      this[`on${event.type}`]?.(event);
      return result;
    }
    tick(next = false) {
      const match = /\/ws\/([a-z0-9]+)@kline_([a-z0-9]+)/.exec(this.url);
      if (!match) throw new Error('Unexpected WebSocket stream');
      const symbol = match[1].toUpperCase(), interval = match[2], step = intervals[interval];
      const time = Math.floor(Date.now() / 1000 / step) * step + (next ? step : 0), p = prices(symbol, time, step);
      this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ e: 'kline', E: Date.now(), s: symbol, k: { t: time * 1000, T: (time + step) * 1000 - 1, s: symbol, i: interval, o: String(p.open), h: String(p.high), l: String(p.low), c: String(p.close), v: '123.45', x: false, n: 10, f: 1, L: 10, q: '1', V: '1', Q: '1', B: '0' } }) }));
    }
    close() {
      if (this.readyState === 3) return;
      clearTimeout(this.timer); this.readyState = 3;
      this.dispatchEvent(new Event('close'));
    }
    send() { throw new Error('No client messages expected for a public single-stream subscription'); }
  };
}

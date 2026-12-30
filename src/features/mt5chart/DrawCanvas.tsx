import { useCallback, useEffect, useId, useMemo, useRef, useState, type PointerEvent as RPointer, type WheelEvent as RWheel } from 'react';
import { CandlestickSeries, ColorType, createChart, HistogramSeries, TickMarkType, type IChartApi, type ISeriesApi, type Logical, type UTCTimestamp } from 'lightweight-charts';
import type { Candle } from '../../../shared/charts';
import { useChartTheme, chartTheme } from '../chart/theme';
import { build, fmtPrice, type Env, type Prim } from './geometry';
import { defaultStyle, drawingId, MAX_DRAWINGS, MAX_POINTS, needsText, toolDef, type Drawing, type Lang, type Mode, type Pt } from './model';
import { toolStyle, useDrawingStore } from './store';
import { chartText } from './texts';
import { ToolIcon } from './icons';

type Api = { chart: IChartApi; series: ISeriesApi<'Candlestick'>; volume: ISeriesApi<'Histogram'>; alive: boolean };
type Drag = { id: string; handle: number | null; start: Pt; orig: Pt[] };
interface Props {
  symbol: string; candles: Candle[]; interval: number; lang: Lang; mode: Mode; emoji: string; image: { src: string; ratio: number } | null;
  /** Black-and-white candles instead of green and red. */
  mono: boolean; title: string;
  selected: string | null; onSelect(id: string | null): void; onMode(mode: Mode): void; onSettings(id: string): void; onOlder(): void;
}
const EMPTY: Drawing[] = [];
// Chart times are shown in this computer's timezone; the axis library itself only knows UTC.
const shift = -new Date().getTimezoneOffset() * 60;
const p2 = (n: number) => String(n).padStart(2, '0');
export const localStamp = (time: number) => { const d = new Date((time + shift) * 1000); return `${p2(d.getUTCDate())}.${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; };
export function precisionOf(candles: Candle[]) {
  return Math.min(8, Math.max(2, ...candles.slice(-100).flatMap(c => [c.open, c.high, c.low, c.close]).map(price => { const s = String(Number(price.toPrecision(10))); return s.includes('e') ? 8 : s.includes('.') ? s.split('.')[1]!.length : 0; })));
}

function Shapes({ prims, passFill }: { prims: Prim[]; passFill?: boolean }) {
  return <>{prims.map((p, i) => {
    if (p.k === 'text') return <text key={i} x={p.x} y={p.y} fill={p.c} fontSize={p.size} fontWeight={p.bold ? 700 : 500} textAnchor={p.anchor ?? 'start'} {...(p.halo ? { stroke: 'var(--color-panel)', strokeWidth: 3, paintOrder: 'stroke' } : {})}>{p.t}</text>;
    if (p.k === 'image') return <image key={i} x={p.x} y={p.y} width={p.w} height={p.h} href={p.href} preserveAspectRatio="none" pointerEvents="visible" />;
    return <g key={i}>
      {p.f && <path d={p.d} fill={p.f} fillOpacity={p.fo ?? 1} pointerEvents={p.ghost || passFill ? 'none' : undefined} />}
      {p.c && <path d={p.d} fill="none" stroke={p.c} strokeWidth={p.w ?? 1} strokeOpacity={p.o ?? 1} strokeDasharray={p.dash} strokeLinecap="round" strokeLinejoin="round" />}
      {p.c && <path d={p.d} fill="none" stroke="transparent" strokeWidth={Math.max(12, (p.w ?? 1) + 8)} pointerEvents="stroke" />}
    </g>;
  })}</>;
}

/** MT5 candles with an unlimited set of editable drawings on top. */
export function DrawCanvas({ symbol, candles, interval, lang, mode, emoji, image, mono, title, selected, onSelect, onMode, onSettings, onOlder }: Props) {
  const text = useMemo(() => chartText(lang), [lang]);
  const base = useChartTheme(), theme = useMemo(() => (mono ? base : { ...base, up: '#089981', down: '#f23645' }), [base, mono]);
  const host = useRef<HTMLDivElement>(null), svg = useRef<SVGSVGElement>(null);
  const [api, setApi] = useState<Api | null>(null);
  const [, redraw] = useState(0);
  const [pending, setPending] = useState<Pt[]>([]), [cursor, setCursor] = useState<Pt | null>(null);
  const [draft, setDraft] = useState<{ id: string; points: Pt[] } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const lastGrab = useRef<{ id: string; at: number } | null>(null), drag = useRef<Drag | null>(null), down = useRef<{ x: number; y: number } | null>(null);
  const clip = useId().replace(/:/g, '');
  const list = useDrawingStore(s => s.books[symbol]?.list) ?? EMPTY;
  const { magnet, keep, hidden, locked, change } = useDrawingStore();
  const precision = useMemo(() => precisionOf(candles), [candles]);

  useEffect(() => {
    if (!host.current) return;
    const c = chartTheme();
    const chart = createChart(host.current, {
      autoSize: true,
      // The attribution required by the chart library's licence is in Settings → About.
      layout: { background: { type: ColorType.Solid, color: c.panel }, textColor: c.text, fontSize: 11, attributionLogo: false },
      rightPriceScale: { minimumWidth: 68, scaleMargins: { top: 0.08, bottom: 0.14 } },
      timeScale: { timeVisible: true, secondsVisible: false, rightOffset: 8, minBarSpacing: 0.05,
        tickMarkFormatter: (time: number, type: TickMarkType) => { const d = new Date(time * 1000); return type === TickMarkType.Year ? String(d.getUTCFullYear()) : type === TickMarkType.Month ? `${p2(d.getUTCMonth() + 1)}.${d.getUTCFullYear()}` : type === TickMarkType.DayOfMonth ? `${d.getUTCDate()}.${p2(d.getUTCMonth() + 1)}` : `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`; } },
      localization: { locale: 'en-GB', timeFormatter: (time: number) => localStamp(time - shift) },
      crosshair: { mode: 0 },
    });
    const series = chart.addSeries(CandlestickSeries, {});
    const volume = chart.addSeries(HistogramSeries, { priceScaleId: 'volume', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('volume').applyOptions({ scaleMargins: { top: 0.88, bottom: 0 } });
    const instance: Api = { chart, series, volume, alive: true };
    chart.subscribeCrosshairMove(e => setHover(e.logical === undefined ? null : Math.round(e.logical)));
    setApi(instance);
    // Follow every pan, zoom and price-axis drag, but only repaint when something moved.
    let frame = 0, last = '';
    const loop = () => {
      if (!instance.alive) return;
      const range = chart.timeScale().getVisibleLogicalRange(), size = chart.paneSize();
      const mark = `${range?.from}|${range?.to}|${size.width}x${size.height}|${series.coordinateToPrice(0)}|${series.coordinateToPrice(size.height)}`;
      if (mark !== last) { last = mark; redraw(v => v + 1); }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(frame); instance.alive = false; chart.remove(); };
  }, []);

  useEffect(() => {
    if (!api?.alive) return;
    api.chart.applyOptions({
      layout: { background: { type: ColorType.Solid, color: theme.panel }, textColor: theme.text }, grid: { vertLines: { color: theme.grid }, horzLines: { color: theme.grid } },
      rightPriceScale: { borderColor: theme.border }, timeScale: { borderColor: theme.border }, crosshair: { vertLine: { color: theme.crosshair }, horzLine: { color: theme.crosshair } },
    });
    api.series.applyOptions({ upColor: theme.up, downColor: theme.down, borderVisible: true, borderUpColor: mono ? theme.text : theme.up, borderDownColor: theme.down, wickUpColor: mono ? theme.text : theme.up, wickDownColor: theme.down });
  }, [api, theme, mono]);

  const shown = useRef<{ first: number; count: number } | null>(null);
  useEffect(() => {
    if (!api?.alive || !candles.length) return;
    const bar = (c: Candle) => ({ time: (c.time + shift) as UTCTimestamp, open: c.open, high: c.high, low: c.low, close: c.close });
    const vol = (c: Candle) => ({ time: (c.time + shift) as UTCTimestamp, value: c.volume, color: c.close >= c.open ? (mono ? '#9a938c55' : `${theme.up}55`) : `${theme.down}55` });
    api.series.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } });
    const before = shown.current, first = candles[0]!.time;
    if (before && before.first === first && candles.length - before.count <= 2 && candles.length >= before.count) {
      for (const c of candles.slice(Math.max(0, before.count - 1))) { api.series.update(bar(c)); api.volume.update(vol(c)); }
    } else {
      api.series.setData(candles.map(bar)); api.volume.setData(candles.map(vol));
      if (!before) api.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - 140), to: candles.length + 8 });
    }
    shown.current = { first, count: candles.length };
  }, [api, candles, precision, theme, mono]);

  // Ask for older history when the left edge comes close.
  const older = useRef(onOlder); older.current = onOlder;
  useEffect(() => {
    if (!api?.alive) return;
    const check = (range: { from: number } | null) => { if (range && range.from < 80 && shown.current) older.current(); };
    api.chart.timeScale().subscribeVisibleLogicalRangeChange(check);
    return () => { if (api.alive) api.chart.timeScale().unsubscribeVisibleLogicalRangeChange(check); };
  }, [api]);

  const size = api?.alive ? api.chart.paneSize() : { width: 0, height: 0 };
  const index = useCallback((time: number) => {
    const n = candles.length; if (!n) return 0;
    if (time <= candles[0]!.time) return (time - candles[0]!.time) / interval;
    if (time >= candles[n - 1]!.time) return n - 1 + (time - candles[n - 1]!.time) / interval;
    let l = 0, r = n - 1; while (r - l > 1) { const m = (l + r) >> 1; if (candles[m]!.time <= time) l = m; else r = m; }
    return l + (time - candles[l]!.time) / (candles[r]!.time - candles[l]!.time);
  }, [candles, interval]);
  const timeAt = useCallback((i: number) => {
    const n = candles.length; if (!n) return 0; const f = Math.floor(i);
    if (f < 0) return Math.round(candles[0]!.time + i * interval);
    if (f >= n - 1) return Math.round(candles[n - 1]!.time + (i - n + 1) * interval);
    return Math.round(candles[f]!.time + (i - f) * (candles[f + 1]!.time - candles[f]!.time));
  }, [candles, interval]);
  // The library places only whole bars, so spots between bars are interpolated.
  const xAt = (i: number) => {
    if (!api) return NaN;
    const f = Math.floor(i), scale = api.chart.timeScale(), a = scale.logicalToCoordinate(f as Logical), b = scale.logicalToCoordinate((f + 1) as Logical);
    return a === null || b === null ? NaN : a + (b - a) * (i - f);
  };
  const env: Env | null = api?.alive && candles.length && size.width > 0 ? {
    w: size.width, h: size.height, bars: candles, interval, precision, index, timeAt,
    x: time => xAt(index(time)), y: price => api.series.priceToCoordinate(price) ?? NaN,
    price: y => api.series.coordinateToPrice(y) ?? NaN, time: x => timeAt(api.chart.timeScale().coordinateToLogical(x) ?? 0),
    clock: localStamp, bg: theme.panel, ink: theme.text, up: theme.target, down: theme.stop,
    words: { bars: text('bars'), target: text('target'), stop: text('stop'), rr: text('rr'), qty: text('qty') },
  } : null;

  const def = toolDef(mode), clicks = mode === 'measure' || mode === 'zoom' ? 2 : def?.clicks ?? 0, drawingMode = mode !== 'cursor';
  useEffect(() => { setPending([]); setCursor(null); }, [mode, symbol]);

  function pointAt(event: { clientX: number; clientY: number; shiftKey: boolean; ctrlKey: boolean }, free = false, from?: Pt): Pt | null {
    if (!svg.current || !api || !env) return null;
    const b = svg.current.getBoundingClientRect(), x = Math.max(0, Math.min(size.width, event.clientX - b.left)), y = Math.max(0, Math.min(size.height, event.clientY - b.top));
    const logical = api.chart.timeScale().coordinateToLogical(x); let price: number | null = api.series.coordinateToPrice(y);
    // coordinateToLogical rounds to a bar; brushes need the exact spot between bars.
    if (logical === null || price === null) return null;
    const x0 = api.chart.timeScale().logicalToCoordinate(logical) ?? x, spacing = Math.abs((api.chart.timeScale().logicalToCoordinate((logical + 1) as Logical) ?? x0 + 1) - x0) || 1;
    if (free) return { time: timeAt(logical + (x - x0) / spacing), price };
    const bar = candles[logical];
    if (magnet !== event.ctrlKey && bar) { const near = [bar.open, bar.high, bar.low, bar.close].map(v => ({ v, d: Math.abs((api.series.priceToCoordinate(v) ?? 1e9) - y) })).sort((p, q) => p.d - q.d)[0]!; if (near.d < 40) price = near.v; }
    if (event.shiftKey && from) price = from.price;
    return { time: timeAt(logical), price };
  }

  function finish(points: Pt[]) {
    setPending([]); setCursor(null);
    if (!api || !env) return;
    if (mode === 'zoom') {
      const a = index(points[0]!.time), b = index(points[1]!.time);
      if (Math.abs(b - a) >= 2) api.chart.timeScale().setVisibleLogicalRange({ from: Math.min(a, b), to: Math.max(a, b) });
      onMode('cursor'); return;
    }
    if (!def || list.length >= MAX_DRAWINGS) { onMode('cursor'); return; }
    const style = { ...toolStyle(mode) };
    let final = points;
    if (mode === 'long' || mode === 'short') {
      const range = api.chart.timeScale().getVisibleLogicalRange(), wide = Math.max(8, Math.round(((range?.to ?? 60) - (range?.from ?? 0)) * 0.16)), risk = Math.abs(env.price(0) - env.price(env.h)) * 0.07, k = mode === 'long' ? 1 : -1, a = points[0]!;
      const end = timeAt(index(a.time) + wide); final = [a, { time: end, price: a.price + risk * 2 * k }, { time: end, price: a.price - risk * k }];
    }
    if (mode === 'image') {
      if (!image) { onMode('cursor'); return; }
      const a = points[0]!, w = 220; final = [a, { time: env.time(env.x(a.time) + w), price: env.price(env.y(a.price) + w * image.ratio) }]; style.image = image.src;
    }
    if (mode === 'emoji') style.text = emoji;
    const drawing: Drawing = { id: drawingId(), tool: mode, points: final, style };
    change(symbol, l => [...l, drawing]);
    if (def.clicks !== 'free') onSelect(drawing.id);
    if (needsText.has(mode) && !style.text) onSettings(drawing.id);
    if (!keep && def.clicks !== 'free') onMode('cursor');
  }

  function pointerDown(event: RPointer<SVGSVGElement>) {
    if (!drawingMode || event.button !== 0) return;
    event.preventDefault();
    if (mode === 'measure' && pending.length === 2) { setPending([]); setCursor(null); return; }
    const free = clicks === 'free', p = pointAt(event, free, pending[pending.length - 1]); if (!p) return;
    svg.current?.setPointerCapture(event.pointerId); down.current = { x: event.clientX, y: event.clientY };
    if (free) { setPending([p]); return; }
    const next = [...pending, p];
    if (typeof clicks === 'number' && next.length >= clicks) { if (mode === 'measure') setPending(next); else finish(next); return; }
    setPending(next.slice(0, MAX_POINTS)); setCursor(p);
  }
  function pointerMove(event: RPointer<SVGSVGElement>) {
    const active = drag.current;
    if (active) {
      const p = pointAt(event, false, active.handle !== null ? active.orig[active.handle === 0 ? 1 : 0] : undefined); if (!p) return;
      const d = list.find(v => v.id === active.id); if (!d) return;
      let points: Pt[];
      if (active.handle !== null) points = moveHandle(d.tool, active.orig, active.handle, p);
      else { const di = Math.round(index(p.time) - index(active.start.time)), dp = p.price - active.start.price; points = active.orig.map(q => ({ time: timeAt(index(q.time) + di), price: q.price + dp })); }
      setDraft({ id: active.id, points }); return;
    }
    if (!drawingMode) return;
    if (clicks === 'free') {
      if (!pending.length || !(event.buttons & 1)) return;
      const p = pointAt(event, true); if (p) setPending(l => (l.length < MAX_POINTS ? [...l, p] : l)); return;
    }
    const p = pointAt(event, false, pending[pending.length - 1]); if (p && !(mode === 'measure' && pending.length === 2)) setCursor(p);
  }
  function pointerUp(event: RPointer<SVGSVGElement>) {
    if (svg.current?.hasPointerCapture(event.pointerId)) svg.current.releasePointerCapture(event.pointerId);
    if (drag.current) {
      const { id } = drag.current; drag.current = null;
      if (draft?.id === id) { const { points } = draft; change(symbol, l => l.map(d => (d.id === id ? { ...d, points } : d))); }
      setDraft(null); return;
    }
    if (clicks === 'free' && pending.length) { const pts = pending; if (pts.length > 1) finish(pts); else setPending([]); return; }
    // Press, drag and release also draws two-point tools.
    const start = down.current; down.current = null;
    if (clicks === 2 && pending.length === 1 && start && Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) {
      const p = pointAt(event, false, pending[0]); if (p) { if (mode === 'measure') setPending([pending[0]!, p]); else finish([pending[0]!, p]); }
    }
  }
  function finishMulti() {
    if (clicks !== 'multi') return;
    // The double click itself added its point twice.
    const pts = pending.filter((p, i) => i === 0 || p.time !== pending[i - 1]!.time || p.price !== pending[i - 1]!.price);
    if (pts.length > 1) finish(pts); else setPending([]);
  }
  function grab(event: RPointer<SVGElement>, d: Drawing, handle: number | null) {
    if (mode !== 'cursor' || event.button !== 0) return;
    event.stopPropagation(); event.preventDefault(); onSelect(d.id);
    // Pointer capture hides the browser's own double click from the drawing, so it is timed here.
    const again = lastGrab.current?.id === d.id && event.timeStamp - lastGrab.current.at < 350; lastGrab.current = { id: d.id, at: event.timeStamp };
    if (again) { drag.current = null; onSettings(d.id); return; }
    if (d.locked || locked) return;
    const start = pointAt(event); if (!start) return;
    drag.current = { id: d.id, handle, start, orig: d.points }; svg.current?.setPointerCapture(event.pointerId);
  }
  function wheel(event: RWheel<SVGSVGElement>) {
    const target = host.current?.querySelector('canvas'), e = event.nativeEvent;
    target?.dispatchEvent(new WheelEvent('wheel', { deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }));
  }

  useEffect(() => {
    if (!api?.alive) return;
    const clear = () => { if (mode === 'cursor') onSelect(null); };
    api.chart.subscribeClick(clear); return () => { if (api.alive) api.chart.unsubscribeClick(clear); };
  }, [api, mode, onSelect]);

  const finishRef = useRef(finishMulti); finishRef.current = finishMulti;
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable]')) return;
      if (event.key === 'Escape') { if (pending.length) setPending([]); else { onMode('cursor'); onSelect(null); } }
      else if (event.key === 'Enter') finishRef.current();
      else if ((event.key === 'Delete' || event.key === 'Backspace') && selected) { event.preventDefault(); change(symbol, l => l.filter(d => d.id !== selected)); onSelect(null); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [pending.length, selected, symbol, change, onMode, onSelect]);

  const bar = candles[hover ?? -1] ?? candles[candles.length - 1];
  const preview: Drawing | null = env && drawingMode && pending.length ? {
    id: 'preview', tool: mode === 'measure' ? 'datePriceRange' : mode === 'zoom' ? 'rect' : mode, points: cursor && clicks !== 'free' && !(mode === 'measure' && pending.length === 2) ? [...pending, cursor] : pending,
    style: mode === 'measure' ? { ...defaultStyle('datePriceRange'), ...tint((pending[1] ?? cursor ?? pending[0]!).price >= pending[0]!.price ? '#2f7bff' : '#ff5c61') } : mode === 'zoom' ? defaultStyle('rect') : toolStyle(mode),
  } : null;
  // Until the last point is set, multi-point tools preview as a plain line.
  const previewPrims = env && preview ? (preview.points.length < 2 ? [] : typeof clicks === 'number' && preview.points.length < clicks && !/^(ew|xabcd|cypher|abcd|headSh|threeD|triP)/.test(preview.tool) ? build({ ...preview, tool: 'trend', style: { ...defaultStyle('trend'), color: preview.style.color } }, env) : build(preview, env)) : [];
  const hint = !drawingMode || (mode === 'measure' && pending.length === 2) ? '' : clicks === 'multi' ? text('hintMulti') : clicks === 'free' ? text('hintFree') : clicks === 1 ? text('hint1') : text('hintN', { i: pending.length + 1, n: clicks });

  return <div className="mt5-canvas" data-testid="chart-canvas">
    <div ref={host} className="mt5-host" />
    <svg ref={svg} data-testid="chart-drawing-overlay" className="mt5-overlay" width={size.width} height={size.height} style={{ pointerEvents: drawingMode ? 'auto' : 'none', cursor: drawingMode ? 'crosshair' : undefined }}
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={() => { drag.current = null; setDraft(null); }} onDoubleClick={finishMulti} onWheel={wheel}
      onContextMenu={e => { e.preventDefault(); if (pending.length) { if (clicks === 'multi') finishMulti(); else setPending([]); } else onMode('cursor'); }}>
      <defs><clipPath id={clip}><rect width={size.width} height={size.height} /></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        {env && !hidden && list.map(d => {
          if (d.hidden) return null;
          const live = draft?.id === d.id ? { ...d, points: draft.points } : d, chosen = selected === d.id;
          return <g key={d.id} data-drawing={d.tool} style={{ pointerEvents: drawingMode ? 'none' : 'visiblePainted', cursor: d.locked || locked ? 'default' : 'move' }} onPointerDown={e => grab(e, d, null)}>
            <Shapes prims={build(live, env)} passFill={d.by === 'claude' && !chosen} />
            {chosen && !d.locked && toolDef(d.tool)?.clicks !== 'free' && live.points.map((p, i) => <circle key={i} cx={env.x(p.time)} cy={env.y(p.price)} r={5.5} fill="var(--color-panel)" stroke="#2f7bff" strokeWidth={2} style={{ cursor: 'grab' }} onPointerDown={e => grab(e, d, i)} />)}
          </g>;
        })}
        <g pointerEvents="none" opacity={0.9}><Shapes prims={previewPrims} />{env && pending.length < 60 && clicks !== 'free' && pending.map((p, i) => <circle key={i} cx={env.x(p.time)} cy={env.y(p.price)} r={4} fill="var(--color-panel)" stroke="#2f7bff" strokeWidth={2} />)}</g>
      </g>
    </svg>
    {bar && <p className="mt5-ohlc"><strong>{title}</strong><b>{localStamp(bar.time)}</b> O <i data-up={bar.close >= bar.open || undefined}>{fmtPrice(bar.open, precision)}</i> H <i data-up={bar.close >= bar.open || undefined}>{fmtPrice(bar.high, precision)}</i> L <i data-up={bar.close >= bar.open || undefined}>{fmtPrice(bar.low, precision)}</i> C <i data-up={bar.close >= bar.open || undefined}>{fmtPrice(bar.close, precision)}</i> V <i data-up={bar.close >= bar.open || undefined}>{Math.round(bar.volume)}</i></p>}
    {hint && <p className="mt5-hint"><ToolIcon id={mode} size={16} />{def ? def.name[lang] : text(mode === 'zoom' ? 'zoom' : 'measure')} · {hint}</p>}
    <button type="button" className="mt5-fit" onClick={() => { api?.chart.priceScale('right').applyOptions({ autoScale: true }); api?.chart.timeScale().fitContent(); }} data-testid="chart-fit">{text('fit')}</button>
  </div>;
}
const tint = (color: string) => ({ color, fillColor: color });

/** Dragging one anchor; positions keep their right edge shared and image/rect corners independent. */
export function moveHandle(tool: string, orig: Pt[], handle: number, p: Pt): Pt[] {
  if ((tool === 'long' || tool === 'short') && orig.length === 3) {
    const [a, b, c] = orig as [Pt, Pt, Pt], k = tool === 'long' ? 1 : -1;
    if (handle === 0) return [{ time: Math.min(p.time, b.time - 1), price: k * p.price < k * b.price && k * p.price > k * c.price ? p.price : a.price }, b, c];
    const time = Math.max(p.time, a.time + 1);
    if (handle === 1) return [a, { time, price: k * p.price > k * a.price ? p.price : b.price }, { ...c, time }];
    return [a, { ...b, time }, { time, price: k * p.price < k * a.price ? p.price : c.price }];
  }
  return orig.map((q, i) => (i === handle ? p : q));
}

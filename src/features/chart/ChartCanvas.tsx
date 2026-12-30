import { Button } from '../../components/ui';
import { useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { CandlestickSeries, LineSeries, ColorType, LineStyle, createChart, type IChartApi, type ISeriesApi, type Logical, type UTCTimestamp } from 'lightweight-charts';
import { useTranslation } from 'react-i18next';
import type { SessionSettings } from '../../../shared/archive';
import type { Candle, ChartDrawing, ChartOpenTrade, DrawingKind, DrawingPoint } from '../../../shared/charts';
import { fibLevels, moveDrawingPoints } from '../../domain/chartDrawings';
import { getSessionBands } from '../../domain/sessions';
import type { AnalysisOverlay } from '../../domain/strategyAnalyzer';
import { placeAnalysisLabels, selectAnalysisLabels, type AnalysisLabelCandidate } from './analysisLabels';
import { chartTheme, useChartTheme } from './theme';

export type DrawingTool = 'select' | DrawingKind;
export interface StrategyChartOverlays { strategyId: string; strategyName: string; color: string; overlays: AnalysisOverlay[] }
interface Props {
  candles: Candle[];
  interval: number;
  drawings: ChartDrawing[];
  trades: ChartOpenTrade[];
  sessions: SessionSettings;
  showSessions: boolean;
  tool: DrawingTool;
  selected: string | null;
  busy: boolean;
  onSelect: (id: string | null) => void;
  onCreate: (points: DrawingPoint[]) => Promise<boolean>;
  onMove: (drawing: ChartDrawing, points: DrawingPoint[]) => Promise<boolean>;
  onDelete: () => void;
  analysisOverlays?: StrategyChartOverlays[];
  appearance?: { type: 'candles' | 'line'; up: string; down: string };
  /** Overlay lines such as moving averages and Bollinger bands. */
  indicators?: ChartIndicatorLine[];
}
export interface ChartIndicatorLine { id: string; color: string; width?: number; dashed?: boolean; points: { time: number; value: number }[] }
type ChartApi = { chart: IChartApi; series: ISeriesApi<'Candlestick'>; alive: boolean };
type Drag = { drawing: ChartDrawing; start: DrawingPoint; points: DrawingPoint[]; changed: boolean };
const sessionColors = { asia: 'var(--color-blue)', london: 'var(--color-purple)', newYork: 'var(--color-warning)' };

function pricePrecision(candles: Candle[]) {
  return Math.min(8, Math.max(2, ...candles.slice(-100).flatMap(candle => [candle.open, candle.high, candle.low, candle.close]).map(price => {
    // Round away float noise (1.2810000000000002) before counting decimals.
    const [mantissa, exponent = '0'] = String(Number(price.toPrecision(10))).toLowerCase().split('e');
    const decimals = mantissa.includes('.') ? mantissa.split('.')[1].length : 0;
    return Math.max(0, decimals - Number(exponent));
  })));
}

export function ChartCanvas({ candles, interval, drawings, trades, sessions, showSessions, tool, selected, busy, onSelect, onCreate, onMove, onDelete, analysisOverlays = [], appearance, indicators = [] }: Props) {
  const { t } = useTranslation();
  const theme = useChartTheme();
  const host = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [api, setApi] = useState<ChartApi | null>(null);
  const [, redraw] = useState(0);
  const [firstPoint, setFirstPoint] = useState<DrawingPoint | null>(null);
  const [cursor, setCursor] = useState<DrawingPoint | null>(null);
  const [draft, setDraft] = useState<{ id: string; points: DrawingPoint[] } | null>(null);
  const drag = useRef<Drag | null>(null);
  const initialized = useRef(false);
  const clipId = useId().replace(/:/g, '');

  useEffect(() => {
    if (!host.current) return;
    const colors = chartTheme();
    const chart = createChart(host.current, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: colors.panel }, textColor: colors.text, fontSize: 11, attributionLogo: true },
      grid: { vertLines: { color: colors.grid }, horzLines: { color: colors.grid } },
      rightPriceScale: { borderColor: colors.border, minimumWidth: 68 },
      timeScale: { borderColor: colors.border, timeVisible: true, secondsVisible: false, rightOffset: 5 },
      localization: { locale: 'en-GB' },
      crosshair: { vertLine: { color: colors.crosshair }, horzLine: { color: colors.crosshair } },
    });
    const series = chart.addSeries(CandlestickSeries, { upColor: colors.up, downColor: colors.down, borderVisible: false, wickUpColor: colors.up, wickDownColor: colors.down });
    const instance: ChartApi = { chart, series, alive: true };
    setApi(instance);
    // Also follows price-axis dragging, for which Lightweight Charts has no public range event.
    const timer = window.setInterval(() => redraw(value => value + 1), 100);
    return () => { window.clearInterval(timer); instance.alive = false; chart.remove(); };
  }, []);

  useEffect(() => {
    if (!api?.alive) return;
    api.chart.applyOptions({
      layout: { background: { type: ColorType.Solid, color: theme.panel }, textColor: theme.text },
      grid: { vertLines: { color: theme.grid }, horzLines: { color: theme.grid } },
      rightPriceScale: { borderColor: theme.border }, timeScale: { borderColor: theme.border },
      crosshair: { vertLine: { color: theme.crosshair }, horzLine: { color: theme.crosshair } },
    });
    api.series.applyOptions({ visible: appearance?.type !== 'line', upColor: appearance?.up || theme.up, downColor: appearance?.down || theme.down, borderVisible: true, borderUpColor: theme.text, borderDownColor: appearance?.down || theme.down, wickUpColor: theme.text, wickDownColor: appearance?.down || theme.down });
  }, [api, theme, appearance]);
  useEffect(() => {
    if (!api?.alive || appearance?.type !== 'line') return;
    const line = api.chart.addSeries(LineSeries, { color: appearance.up || theme.text, lineWidth: 2 });
    line.setData(candles.map(c => ({ time: c.time as UTCTimestamp, value: c.close })));
    return () => { if (api.alive) api.chart.removeSeries(line); };
  }, [api, candles, appearance, theme]);

  useEffect(() => {
    if (!api?.alive) return;
    const precision = pricePrecision(candles);
    api.series.applyOptions({ priceFormat: { type: 'price', precision, minMove: 10 ** -precision } });
    api.series.setData(candles.map(candle => ({ ...candle, time: candle.time as UTCTimestamp })));
    if (candles.length && !initialized.current) {
      initialized.current = true;
      api.chart.timeScale().setVisibleLogicalRange({ from: Math.max(0, candles.length - 120), to: candles.length + 5 });
    }
  }, [api, candles]);

  useEffect(() => {
    if (!api?.alive || !indicators.length) return;
    const series = indicators.map(line => {
      const s = api.chart.addSeries(LineSeries, { color: line.color, lineWidth: (line.width ?? 2) as 1 | 2 | 3 | 4, lineStyle: line.dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false, lastValueVisible: false, crosshairMarkerVisible: false });
      s.setData(line.points.map(p => ({ time: p.time as UTCTimestamp, value: p.value })));
      return s;
    });
    return () => { if (api.alive) for (const s of series) api.chart.removeSeries(s); };
  }, [api, indicators]);

  useEffect(() => {
    if (!api?.alive) return;
    const lines = trades.flatMap(trade => ([
      { price: trade.entry, color: theme.entry, label: t('chart.entry') },
      { price: trade.stopLoss, color: theme.stop, label: 'SL' },
      { price: trade.takeProfit, color: theme.target, label: 'TP' },
    ]).filter(line => line.price !== null && line.price > 0).map(line => api.series.createPriceLine({
      price: line.price!, color: line.color, lineWidth: 1, lineStyle: LineStyle.Dashed,
      axisLabelVisible: true, title: `${trade.accountName} · ${line.label}`,
    })));
    return () => { if (api.alive) for (const line of lines) api.series.removePriceLine(line); };
  }, [api, trades, t, theme]);

  useEffect(() => { setFirstPoint(null); setCursor(null); }, [tool]);
  useEffect(() => {
    if (!api?.alive) return;
    const deselect = () => { if (tool === 'select') onSelect(null); };
    api.chart.subscribeClick(deselect);
    return () => { if (api.alive) api.chart.unsubscribeClick(deselect); };
  }, [api, tool, onSelect]);
  const size = api?.chart.paneSize() ?? { width: 0, height: 0 };
  function timeForLogical(logical: number) {
    if (!candles.length) return 0;
    const index = Math.floor(logical);
    if (index < 0) return candles[0].time + logical * interval;
    if (index >= candles.length - 1) return candles[candles.length - 1].time + (logical - candles.length + 1) * interval;
    return candles[index].time + (logical - index) * (candles[index + 1].time - candles[index].time);
  }
  function xForTime(time: number) {
    if (!api || !candles.length) return null;
    let logical: number;
    if (time <= candles[0].time) logical = (time - candles[0].time) / interval;
    else if (time >= candles[candles.length - 1].time) logical = candles.length - 1 + (time - candles[candles.length - 1].time) / interval;
    else {
      let left = 0; let right = candles.length - 1;
      while (right - left > 1) { const middle = Math.floor((left + right) / 2); if (candles[middle].time <= time) left = middle; else right = middle; }
      logical = left + (time - candles[left].time) / (candles[right].time - candles[left].time);
    }
    return api.chart.timeScale().logicalToCoordinate(logical as Logical);
  }
  function pointAt(event: ReactPointerEvent<SVGElement>): DrawingPoint | null {
    if (!svg.current || !api || !candles.length) return null;
    const bounds = svg.current.getBoundingClientRect();
    const x = event.clientX - bounds.left; const y = event.clientY - bounds.top;
    if (x < 0 || x > size.width || y < 0 || y > size.height) return null;
    const logical = api.chart.timeScale().coordinateToLogical(x);
    const price = api.series.coordinateToPrice(y);
    if (logical === null || price === null || price <= 0) return null;
    return { time: Math.round(timeForLogical(logical)), price };
  }
  function beginMove(event: ReactPointerEvent<SVGElement>, drawing: ChartDrawing) {
    if (tool !== 'select' || busy || event.button !== 0) return;
    const start = pointAt(event); if (!start) return;
    event.stopPropagation(); event.preventDefault();
    svg.current?.parentElement?.focus();
    onSelect(drawing.id);
    drag.current = { drawing, start, points: drawing.points, changed: false };
    svg.current?.setPointerCapture(event.pointerId);
  }
  function pointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    const point = pointAt(event);
    if (!point) return;
    setCursor(point);
    if (!drag.current) return;
    try {
      const points = moveDrawingPoints(drag.current.drawing.points, point.time - drag.current.start.time, point.price - drag.current.start.price);
      drag.current.points = points;
      drag.current.changed = Math.abs(point.time - drag.current.start.time) > 0 || Math.abs(point.price - drag.current.start.price) > 0;
      setDraft({ id: drag.current.drawing.id, points });
    } catch { /* Ignore moves that would put a price/time outside the supported domain. */ }
  }
  async function pointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    if (!drag.current) return;
    const current = drag.current; drag.current = null;
    if (svg.current?.hasPointerCapture(event.pointerId)) svg.current.releasePointerCapture(event.pointerId);
    if (current.changed) await onMove(current.drawing, current.points);
    setDraft(null);
  }
  async function place(event: ReactPointerEvent<SVGSVGElement>) {
    if (tool === 'select' || busy || event.button !== 0) return;
    const point = pointAt(event); if (!point) return;
    event.preventDefault();
    svg.current?.parentElement?.focus();
    if (tool === 'horizontal' || tool === 'text') { await onCreate([point]); return; }
    if (!firstPoint) { setFirstPoint(point); return; }
    if (await onCreate([firstPoint, point])) { setFirstPoint(null); setCursor(null); }
  }
  function shape(drawing: Pick<ChartDrawing, 'kind' | 'points' | 'color' | 'text'>, isSelected: boolean) {
    if (drawing.kind === 'fib' && (drawing.points.length !== 2 || drawing.points[0].time === drawing.points[1].time || drawing.points[0].price === drawing.points[1].price)) return null;
    const points = drawing.points.map(point => ({ x: xForTime(point.time), y: api?.series.priceToCoordinate(point.price) ?? null }));
    if (points.some(point => point.x === null || point.y === null)) return null;
    const [first, last = first] = points as { x: number; y: number }[];
    const stroke = drawing.color.toLowerCase() === theme.defaultDrawing.toLowerCase() ? 'var(--color-warning)' : drawing.color;
    const width = isSelected ? 2.5 : 1.5;
    let content;
    if (drawing.kind === 'horizontal') content = <><line x1={0} x2={size.width} y1={first.y} y2={first.y} stroke="transparent" strokeWidth={14} /><line x1={0} x2={size.width} y1={first.y} y2={first.y} stroke={stroke} strokeWidth={width} /></>;
    else if (drawing.kind === 'trend') content = <><line x1={first.x} x2={last.x} y1={first.y} y2={last.y} stroke="transparent" strokeWidth={14} /><line x1={first.x} x2={last.x} y1={first.y} y2={last.y} stroke={stroke} strokeWidth={width} /></>;
    else if (drawing.kind === 'rectangle') content = <rect x={Math.min(first.x, last.x)} y={Math.min(first.y, last.y)} width={Math.abs(last.x - first.x)} height={Math.abs(last.y - first.y)} fill={stroke} fillOpacity={0.13} stroke={stroke} strokeWidth={width} />;
    else if (drawing.kind === 'text') content = <text x={first.x} y={first.y} fill={stroke} fontSize={13} stroke="var(--color-panel)" strokeWidth={3} paintOrder="stroke" pointerEvents="all">{drawing.text}</text>;
    else content = fibLevels(drawing.points).map(level => {
      const y = api?.series.priceToCoordinate(level.price); if (y == null) return null;
      return <g key={level.ratio}><line x1={first.x} x2={last.x} y1={y} y2={y} stroke="transparent" strokeWidth={12} /><line x1={first.x} x2={last.x} y1={y} y2={y} stroke={stroke} strokeWidth={width} /><text x={Math.min(first.x, last.x) + 3} y={y - 4} fill={stroke} fontSize={10}>{(level.ratio * 100).toFixed(1)}%</text></g>;
    });
    return <>{content}{isSelected && points.map((point, index) => <circle key={index} cx={point.x!} cy={point.y!} r={4} fill="var(--color-panel)" stroke={stroke} strokeWidth={2} />)}</>;
  }
  let bands: ReturnType<typeof getSessionBands> = [];
  if (showSessions && api && candles.length) {
    const visible = api.chart.timeScale().getVisibleLogicalRange();
    if (visible) {
      const from = Math.max(0, Math.floor(timeForLogical(visible.from)));
      const to = Math.min(4102444800, Math.ceil(timeForLogical(visible.to)));
      if (to > from && to - from <= 3660 * 86400) bands = getSessionBands(from, to, sessions);
    }
  }
  function analysisShape(overlay: AnalysisOverlay, color: string) {
    if (overlay.type === 'marker') {
      const x = xForTime(overlay.time); const y = api?.series.priceToCoordinate(overlay.price);
      if (x == null || y == null || x < -80 || x > size.width + 80) return null;
      return <circle cx={x} cy={y} r={overlay.kind.startsWith('structure_') ? 2 : 3.5} fill={color} opacity={overlay.kind.startsWith('structure_') ? 0.65 : 1} pointerEvents="all" />;
    }
    const x1 = xForTime(overlay.fromTime); const x2 = xForTime(overlay.toTime);
    if (x1 == null || x2 == null || x2 < 0 || x1 > size.width) return null;
    const left = Math.max(0, x1); const right = Math.min(size.width, x2);
    if (overlay.type === 'level') {
      const y = api?.series.priceToCoordinate(overlay.price); if (y == null) return null;
      return <line x1={left} x2={right} y1={y} y2={y} stroke={color} opacity={overlay.active ? 0.8 : 0.25} strokeWidth={1.3} strokeDasharray={overlay.active ? '5 3' : '2 5'} pointerEvents="stroke" />;
    }
    const upper = api?.series.priceToCoordinate(overlay.high); const lower = api?.series.priceToCoordinate(overlay.low);
    if (upper == null || lower == null) return null;
    return <rect x={left} y={upper} width={Math.max(1, right - left)} height={Math.max(1, lower - upper)} fill={color} fillOpacity={overlay.kind.startsWith('killzone_') ? 0.025 : overlay.active ? 0.055 : 0.015} stroke={color} strokeOpacity={overlay.active ? 0.3 : 0.12} strokeDasharray="3 3" pointerEvents="stroke" />;
  }
  const labelCandidates: AnalysisLabelCandidate[] = [];
  const labelColors = new Map<string, string>();
  for (const group of analysisOverlays) {
    const selectedLabels = selectAnalysisLabels(group.overlays);
    for (const overlay of group.overlays) {
      const priority = selectedLabels.get(overlay.id); if (priority === undefined) continue;
      const time = overlay.type === 'marker' ? overlay.time : overlay.toTime;
      const x = xForTime(time);
      const price = overlay.type === 'zone' ? overlay.high : overlay.price;
      const y = api?.series.priceToCoordinate(price);
      if (x == null || y == null || x < 0 || x > size.width || y < 0 || y > size.height) continue;
      const id = group.strategyId + ':' + overlay.id;
      const text = t(`analysis.patterns.${overlay.kind}`, { defaultValue: overlay.label }) + (overlay.type === 'level' && overlay.touches > 0 ? ' · ' + overlay.touches : '');
      labelColors.set(id, group.color);
      labelCandidates.push({ id, x: x + 6, y: y - 9, text, priority, detectedAt: overlay.detectedAt });
    }
  }
  const analysisLabels = placeAnalysisLabels(labelCandidates, size.width, size.height);
  return <div className="relative" data-testid="chart-canvas" tabIndex={0} aria-label={t('chart.canvasLabel')} onKeyDown={event => {
    if (event.key === 'Escape') { setFirstPoint(null); onSelect(null); }
    const drawing = drawings.find(value => value.id === selected); if (!drawing || busy) return;
    if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); onDelete(); }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) {
      event.preventDefault();
      const change = Math.max(Math.abs(drawing.points[0].price) / 1000, 10 ** -pricePrecision(candles));
      try { void onMove(drawing, moveDrawingPoints(drawing.points, event.key === 'ArrowLeft' ? -interval : event.key === 'ArrowRight' ? interval : 0, event.key === 'ArrowUp' ? change : event.key === 'ArrowDown' ? -change : 0)); } catch { /* Keep the existing drawing. */ }
    }
  }}>
    <div ref={host} className="relative z-0 h-[380px] w-full" />
    <svg ref={svg} data-testid="chart-drawing-overlay" className="absolute left-0 top-0 z-10" width={size.width} height={size.height} style={{ pointerEvents: tool === 'select' ? 'none' : 'auto', cursor: tool === 'select' ? undefined : 'crosshair', touchAction: 'none' }} onPointerDown={event => void place(event)} onPointerMove={pointerMove} onPointerUp={event => void pointerUp(event)} onPointerCancel={() => { drag.current = null; setDraft(null); }}>
      <defs><clipPath id={clipId}><rect width={size.width} height={size.height} /></clipPath></defs>
      <g clipPath={`url(#${clipId})`}>
        {bands.map(band => { const x1 = xForTime(band.start); const x2 = xForTime(band.end); return x1 === null || x2 === null ? null : <rect key={`${band.name}-${band.start}`} x={x1} width={Math.max(0, x2 - x1)} y={0} height={size.height} fill={sessionColors[band.name]} opacity={0.06} pointerEvents="none" data-session={band.name} />; })}
        {analysisOverlays.map(group => <g key={group.strategyId} data-testid="analysis-overlay" data-strategy-id={group.strategyId} pointerEvents="none" aria-label={group.strategyName}>{group.overlays.map(overlay => <g key={overlay.id} data-analysis-kind={overlay.kind} data-detected-at={overlay.detectedAt}><title>{group.strategyName} · {t(`analysis.patterns.${overlay.kind}`, { defaultValue: overlay.label })} · {t('analysis.detectedAt', { time: new Date(overlay.detectedAt * 1000).toISOString() })}</title>{analysisShape(overlay, group.color)}</g>)}</g>)}
        {analysisLabels.map(label => <g key={label.id} pointerEvents="none" data-testid="analysis-overlay-label"><rect x={label.x - 3} y={label.y - 11} width={label.width} height={15} rx={2} fill="var(--color-panel)" fillOpacity={0.9} /><text x={label.x} y={label.y} fill={labelColors.get(label.id)} fontSize={10} fontWeight={label.priority === 0 ? 700 : 400}>{label.text}</text></g>)}
        {drawings.map(drawing => <g key={drawing.id} data-testid={`drawing-${drawing.id}`} data-kind={drawing.kind} style={{ pointerEvents: tool === 'select' ? 'visiblePainted' : 'none', cursor: 'move' }} onPointerDown={event => beginMove(event, drawing)}>{shape(draft?.id === drawing.id ? { ...drawing, points: draft.points } : drawing, selected === drawing.id)}</g>)}
        {firstPoint && cursor && tool !== 'select' && <g pointerEvents="none" opacity={0.7}>{shape({ kind: tool, points: [firstPoint, cursor], text: '', color: 'var(--color-warning)' }, true)}</g>}
      </g>
    </svg>
    <Button variant="ghost" type="button" onClick={() => api?.chart.timeScale().fitContent()} className="absolute right-20 top-2 z-20 rounded border border-line bg-panel/90 px-2 py-1 text-[10px] text-muted hover:text-foreground" data-testid="chart-fit">{t('chart.fit')}</Button>
  </div>;
}

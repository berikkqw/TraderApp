import { Button, Card, Checkbox, Input, Select } from '../../components/ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { chartTimeframes, timeframeSeconds, type ChartContext, type ChartError, type ChartOpenTrade, type ChartTimeframe, type MarketProviderId, type MarketSymbol } from '../../../shared/charts';
import { validateChartDrawingInput } from '../../domain/chartDrawings';
import { useAppStore } from '../../store/app';
import { ChartCanvas, type DrawingTool } from './ChartCanvas';
import { ChartErrorNotice, buttonClass, controlClass } from './common';
import { useDrawings } from './useDrawings';
import { useMarketData } from './useMarketData';
import { chartTheme } from './theme';

export function ChartPane({ index, context }: { index: number; context: ChartContext }) {
  const { t, i18n } = useTranslation();
  const [provider, setProvider] = useState<MarketProviderId>('binance');
  const [symbol, setSymbol] = useState('BTCUSDT');
  const [timeframe, setTimeframe] = useState<ChartTimeframe>('M15');
  const [retry, setRetry] = useState(0);
  const [appearance, setAppearance] = useState<{ type: 'candles' | 'line'; up: string; down: string }>(() => {
    try { const a = JSON.parse(localStorage.getItem('chart-appearance-' + index) ?? 'null'); if (a && ['candles', 'line'].includes(a.type) && [a.up,a.down].every(c => c === '' || /^#[0-9a-f]{6}$/i.test(c))) return a; } catch { /* Use defaults. */ }
    return { type: 'candles', up: '', down: '' };
  });
  useEffect(() => { try { localStorage.setItem('chart-appearance-' + index, JSON.stringify(appearance)); } catch { /* Session only. */ } }, [appearance, index]);
  const [symbols, setSymbols] = useState<MarketSymbol[]>([]);
  const [symbolError, setSymbolError] = useState<ChartError | null>(null);
  const [tool, setTool] = useState<DrawingTool>('select');
  const [text, setText] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [drawingError, setDrawingError] = useState<ChartError | null>(null);
  const [showSessions, setShowSessions] = useState(true);
  const [trades, setTrades] = useState<ChartOpenTrade[]>([]);
  const [tradeError, setTradeError] = useState<ChartError | null>(null);
  const [tradeRefresh, setTradeRefresh] = useState(0);
  const operation = useRef(0);
  const data = useMarketData({ provider, symbol, timeframe }, retry);
  const drawingStore = useDrawings({ provider, symbol });
  const setPage = useAppStore(state => state.setPage);
  useEffect(() => {
    let disposed = false;
    setSymbols([]); setSymbolError(null);
    void window.desktop.invoke('chart:symbols', { provider }).then(result => {
      if (disposed) return;
      if (result.ok) setSymbols(result.value); else setSymbolError(result.error);
    }).catch(() => { if (!disposed) setSymbolError('CHART_FAILED'); });
    return () => { disposed = true; };
  }, [provider, retry]);
  useEffect(() => {
    let disposed = false;
    setTrades([]); setTradeError(null);
    void window.desktop.invoke('chart:open-trades', { symbol }).then(result => {
      if (disposed) return;
      if (result.ok) setTrades(result.value); else setTradeError(result.error);
    }).catch(() => { if (!disposed) setTradeError('CHART_FAILED'); });
    const timer = window.setInterval(() => setTradeRefresh(value => value + 1), 30000);
    return () => { disposed = true; window.clearInterval(timer); };
  }, [symbol, tradeRefresh, retry]);
  useEffect(() => { operation.current++; setSelected(null); setTool('select'); setDrawingError(null); }, [provider, symbol]);
  useEffect(() => { if (selected && !drawingStore.drawings.some(value => value.id === selected)) setSelected(null); }, [drawingStore.drawings, selected]);
  const visibleError = data.error ?? symbolError;
  const changeProvider = (value: MarketProviderId) => { setProvider(value); setSymbol(value === 'binance' ? 'BTCUSDT' : 'EURUSD'); };
  const selectedDrawing = drawingStore.drawings.find(value => value.id === selected);
  const remove = async () => { if (!selectedDrawing) return; if (await drawingStore.remove(selectedDrawing)) setSelected(null); };
  return <Card aria-label={t('chart.pane', { number: index + 1 })} data-testid={`chart-pane-${index}`} className="min-w-0 overflow-hidden rounded-xl border border-line bg-panel hover:!translate-y-0">
    <details className="border-b border-line p-3"><summary>{t('chart.appearance')}</summary><div className="mt-3 flex items-center gap-3"><Select aria-label={t('chart.appearance')} value={appearance.type} onChange={e => setAppearance({ ...appearance, type: e.target.value as 'candles' | 'line' })}><option value="candles">▥ OHLC</option><option value="line">↗ Line</option></Select><label>↑ <input type="color" aria-label={t('analysis.up')} value={appearance.up || chartTheme().up} onChange={e => setAppearance({ ...appearance, up: e.target.value })}/></label><label>↓ <input type="color" aria-label={t('analysis.down')} value={appearance.down || chartTheme().down} onChange={e => setAppearance({ ...appearance, down: e.target.value })}/></label><Button aria-label={t('chart.refresh')} onClick={() => setAppearance({ type: 'candles', up: '', down: '' })}>↺</Button></div></details>
    <div className="flex flex-wrap items-end gap-2 border-b border-line p-3">
      <label className="flex min-w-0 flex-col gap-1 text-[10px] text-muted">{t('chart.provider')}<Select value={provider} onChange={event => changeProvider(event.target.value as MarketProviderId)} className={controlClass} data-testid="chart-provider"><option value="binance">Binance</option><option value="forex">{t('chart.forexStub')}</option></Select></label>
      <label className="flex min-w-0 flex-1 flex-col gap-1 text-[10px] text-muted">{t('chart.instrument')}<Select value={symbol} onChange={event => setSymbol(event.target.value)} className={controlClass} data-testid="chart-symbol">{!symbols.some(value => value.symbol === symbol) && <option value={symbol}>{symbol}</option>}{symbols.map(value => <option key={value.symbol} value={value.symbol}>{value.symbol}</option>)}</Select></label>
      <label className="flex flex-col gap-1 text-[10px] text-muted">{t('chart.timeframe')}<Select value={timeframe} onChange={event => setTimeframe(event.target.value as ChartTimeframe)} className={controlClass} data-testid="chart-timeframe">{chartTimeframes.map(value => <option key={value} value={value}>{value}</option>)}</Select></label>
      <Button type="button" onClick={() => { setRetry(value => value + 1); setTradeRefresh(value => value + 1); void drawingStore.refresh(); }} className={buttonClass} data-testid="chart-retry">{t('chart.refresh')}</Button>
    </div>
    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[10px] text-muted"><span role="status" data-testid="chart-status" className={data.status === 'live' ? 'text-accent' : data.status === 'error' ? 'text-warning' : ''}>{t(`chart.status.${data.status}`)} · {t('chart.candles', { count: data.candles.length })}</span><label className="flex items-center gap-2"><Checkbox type="checkbox" checked={showSessions} onChange={event => setShowSessions(event.target.checked)} className="accent-accent" />{t('chart.showSessions')}</label><span>{t('chart.chartUtc')}</span></div>
    {visibleError && <div className="space-y-2 px-3 pb-3"><ChartErrorNotice error={visibleError} />{provider === 'forex' && <Button type="button" className={buttonClass} onClick={() => setPage('settings')}>{t('chart.openSettings')}</Button>}</div>}
    <div className="flex flex-wrap items-center gap-1 border-y border-line px-3 py-2" role="toolbar" aria-label={t('chart.drawings')}>
      {(['select', 'horizontal', 'trend', 'rectangle', 'text', 'fib'] as const).map(kind => <Button variant="ghost" type="button" key={kind} data-testid={`drawing-tool-${kind}`} aria-pressed={tool === kind} disabled={!data.candles.length || drawingStore.busy} onClick={() => { setTool(kind); setDrawingError(null); }} className={`rounded px-2 py-1.5 text-[10px] disabled:opacity-40 ${tool === kind ? 'bg-accent/15 text-accent' : 'text-muted hover:bg-foreground/5'}`}>{t(`chart.tools.${kind}`)}</Button>)}
      <Button variant="ghost" type="button" data-testid="drawing-delete" disabled={!selectedDrawing || drawingStore.busy} onClick={() => void remove()} className="ml-auto rounded px-2 py-1.5 text-[10px] text-loss hover:bg-loss/10 disabled:opacity-30">{t('chart.deleteDrawing')}</Button>
    </div>
    {tool === 'text' && <label className="mx-3 mt-3 flex flex-col gap-1 text-xs text-muted">{t('chart.labelText')}<Input value={text} maxLength={200} onChange={event => setText(event.target.value)} data-testid="drawing-text" className={controlClass} /></label>}
    {tool !== 'select' && <p className="px-3 py-2 text-xs text-warning">{t(tool === 'horizontal' || tool === 'text' ? 'chart.onePointHint' : 'chart.twoPointHint')}</p>}
    {(drawingStore.error || drawingError) && <div className="p-3"><ChartErrorNotice error={drawingError ?? drawingStore.error} /></div>}
    {data.loading && !data.candles.length && <p role="status" className="p-3 text-xs text-muted">{t('chart.loading')}</p>}
    {!data.loading && !data.candles.length && !visibleError && <p className="p-3 text-sm text-muted">{t('chart.empty')}</p>}
    <ChartCanvas appearance={appearance} key={`${provider}:${symbol}:${timeframe}`} candles={data.candles} interval={timeframeSeconds[timeframe]} drawings={drawingStore.drawings} trades={trades} sessions={context.sessions} showSessions={showSessions} tool={tool} selected={selected} busy={drawingStore.busy} onSelect={setSelected} onMove={drawingStore.move} onDelete={() => void remove()} onCreate={async points => {
      if (tool === 'select') return false;
      const current = operation.current;
      let input;
      try { input = validateChartDrawingInput({ provider, symbol, kind: tool, points, text: tool === 'text' ? text : '', color: chartTheme().defaultDrawing }); }
      catch { setDrawingError('VALIDATION_ERROR'); return false; }
      const ok = await drawingStore.create(input);
      if (ok && current === operation.current) { setTool('select'); setDrawingError(null); }
      return ok;
    }} />
    <div className="border-t border-line p-3">
      <p className="text-[10px] leading-4 text-muted">{t('chart.moveHint')}</p>
      <div className="mt-2 flex max-h-20 flex-wrap gap-1 overflow-y-auto" data-testid="chart-drawing-list">{drawingStore.drawings.map((drawing, position) => <Button variant="ghost" type="button" key={drawing.id} aria-pressed={selected === drawing.id} onClick={() => { setSelected(drawing.id); setTool('select'); }} data-testid={`drawing-select-${drawing.id}`} className={`max-w-full truncate rounded border px-2 py-1 text-[10px] ${selected === drawing.id ? 'border-accent/50 text-accent' : 'border-line text-muted'}`}>{position + 1}. {drawing.kind === 'text' ? drawing.text : t(`chart.tools.${drawing.kind}`)}</Button>)}</div>
    </div>
    <details className="border-t border-line p-3"><summary className="cursor-pointer text-xs text-muted">{t('chart.openTrades', { count: trades.length })}</summary><p className="mt-2 text-[10px] leading-4 text-muted">{t('chart.openTradesHint')}</p><ChartErrorNotice error={tradeError} />{trades.map(trade => <p key={trade.id} data-testid="chart-open-trade" className="mt-2 break-words text-[10px] leading-5">{trade.accountName} · {trade.side === 'buy' ? t('chart.buy') : t('chart.sell')} · {trade.lots} {t('chart.lots')} · {t('chart.entry')} {trade.entry} / SL {trade.stopLoss ?? '—'} / TP {trade.takeProfit ?? '—'}{trade.floatingPnlMinor !== null && <> · {new Intl.NumberFormat(i18n.language === 'kk' ? 'kk-KZ' : 'ru-RU', { style: 'currency', currency: trade.currency }).format(trade.floatingPnlMinor / 100)}</>}</p>)}</details>
  </Card>;
}

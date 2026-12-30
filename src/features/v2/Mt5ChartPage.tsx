import { useCallback, useEffect, useMemo, useState, type KeyboardEvent as RKey } from 'react';
import { useTranslation } from 'react-i18next';
import { Eraser, GraduationCap, Palette, PanelRightClose, PanelRightOpen, Plus, Sparkles, X } from 'lucide-react';
import { timeframeSeconds, type ChartTimeframe } from '../../../shared/charts';
import { DrawCanvas, precisionOf } from '../mt5chart/DrawCanvas';
import { QuickBar, SettingsDialog } from '../mt5chart/DrawingSettings';
import { FavouriteBar, HistoryButtons, ToolRail } from '../mt5chart/ToolRail';
import { readImage } from '../mt5chart/image';
import { toolDefs, type Lang, type Mode } from '../mt5chart/model';
import { useDrawingStore } from '../mt5chart/store';
import { loadTabs, newTabId, saveTabs, type Tab } from '../mt5chart/tabs';
import { chartText } from '../mt5chart/texts';
import { guideText } from '../mt5chart/guideTexts';
import { AnalysisGuide, Watchlist } from '../mt5chart/SidePanel';
import { useCandles } from '../mt5chart/useCandles';
import { chooseStrategy, useStrategies } from './strategyChoice';

const TIMEFRAMES: ChartTimeframe[] = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];
const hotkeys = new Map([...toolDefs.values()].filter(t => t.hot).map(t => [t.hot!, t.id]));

const saved = (key: string, fallback: string) => { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } };
const remember = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* Layout only. */ } };

/** MT5 charts in tabs with a full set of drawing tools; Claude draws its analysis by a taught strategy. */
export function Mt5ChartPage() {
  const { t, i18n } = useTranslation();
  const lang = (['kk', 'ru', 'en'].includes(i18n.language) ? i18n.language : 'ru') as Lang, c = chartText(lang), g = guideText(lang);
  const [side, setSide] = useState(() => saved('charts.side', 'guide')), [mono, setMono] = useState(() => saved('charts.mono', '') === '1'), [allTools, setAllTools] = useState(() => saved('charts.allTools', '') === '1');
  useEffect(() => remember('charts.side', side), [side]);
  useEffect(() => remember('charts.mono', mono ? '1' : ''), [mono]);
  useEffect(() => remember('charts.allTools', allTools ? '1' : ''), [allTools]);
  const [{ tabs, active: activeId }, setLayout] = useState(loadTabs);
  const active = tabs.find(tab => tab.id === activeId) ?? tabs[0]!;
  useEffect(() => saveTabs(tabs, active.id), [tabs, active.id]);
  useEffect(() => { const reload = () => setLayout(loadTabs()); window.addEventListener('charts:reload', reload); return () => window.removeEventListener('charts:reload', reload); }, []);
  const update = (patch: Partial<Tab>) => setLayout(l => ({ ...l, tabs: l.tabs.map(tab => (tab.id === active.id ? { ...tab, ...patch } : tab)) }));
  const addTab = () => setLayout(l => { if (l.tabs.length >= 12) return l; const tab = { id: newTabId(), symbol: active.symbol, timeframe: active.timeframe }; return { tabs: [...l.tabs, tab], active: tab.id }; });
  const closeTab = (id: string) => setLayout(l => { const rest = l.tabs.filter(tab => tab.id !== id); return { tabs: rest.length ? rest : [{ id: newTabId(), symbol: 'XAUUSD', timeframe: 'H1' }], active: id === active.id ? '' : l.active }; });
  const [symbolText, setSymbolText] = useState(active.symbol);
  useEffect(() => setSymbolText(active.symbol), [active.symbol, active.id]);
  function applySymbol() { const s = symbolText.trim().toUpperCase(); if (/^[A-Z0-9][A-Z0-9._#-]{1,19}$/.test(s)) update({ symbol: s }); else setSymbolText(active.symbol); }

  const { candles, name, error, older, loadOlder } = useCandles(active.symbol, active.timeframe);
  const { strategies, chosen } = useStrategies();
  const [mode, setMode] = useState<Mode>('cursor'), [selected, setSelected] = useState<string | null>(null), [editing, setEditing] = useState<string | null>(null);
  const [emoji, setEmoji] = useState('🔥'), [image, setImage] = useState<{ src: string; ratio: number } | null>(null), [note, setNote] = useState('');
  const { open, undo, redo, change, error: storeError } = useDrawingStore();
  const list = useDrawingStore(s => s.books[active.symbol]?.list), ready = useDrawingStore(s => !!s.books[active.symbol]?.loaded);
  useEffect(() => { void open(active.symbol); setSelected(null); setEditing(null); setMode('cursor'); }, [active.symbol, open]);
  const drawing = list?.find(d => d.id === selected), edited = list?.find(d => d.id === editing), hasClaude = !!list?.some(d => d.by === 'claude');
  const pickMode = useCallback((next: Mode) => { setMode(next); if (next !== 'cursor') setSelected(null); }, []);
  const pickImage = useCallback(() => { setNote(''); void readImage().then(v => { if (v) { setImage(v); pickMode('image'); } }).catch(() => setNote(chartText(lang)('imageError'))); }, [lang, pickMode]);
  const closeSettings = useCallback(() => setEditing(null), []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest('input, textarea, select, [contenteditable], [role="dialog"]')) return;
      // Physical keys, so the shortcuts also work on Kazakh and Russian layouts.
      const letter = e.code.startsWith('Key') ? e.code.slice(3) : '';
      if (e.ctrlKey && !e.altKey && letter === 'Z') { e.preventDefault(); if (e.shiftKey) redo(active.symbol); else undo(active.symbol); return; }
      if (e.ctrlKey && !e.altKey && letter === 'Y') { e.preventDefault(); redo(active.symbol); return; }
      if (e.altKey && !e.ctrlKey && letter) { const tool = hotkeys.get(`Alt+${e.shiftKey ? 'Shift+' : ''}${letter}`); if (tool) { e.preventDefault(); pickMode(tool); } }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, [active.symbol, redo, undo, pickMode]);

  const last = candles[candles.length - 1], prev = candles[candles.length - 2], move = last && prev ? ((last.close - prev.close) / prev.close) * 100 : null;
  const onKey = (e: RKey<HTMLInputElement>) => { if (e.key === 'Enter') applySymbol(); if (e.key === 'Escape') setSymbolText(active.symbol); };
  const off = !candles.length || !ready, precision = useMemo(() => precisionOf(candles), [candles]);

  const setFrame = useCallback((timeframe: ChartTimeframe) => setLayout(l => ({ ...l, tabs: l.tabs.map(tab => (tab.id === active.id ? { ...tab, timeframe } : tab)) })), [active.id]);
  return <div className="v4-charts tv" data-testid="mt5-charts" data-side={side !== 'off' || undefined}>
    {tabs.length > 1 && <div className="v4-chart-tabs" role="tablist" aria-label={t('v2.charts.tabs')}>
      {tabs.map(tab => <div key={tab.id} className="v4-chart-tab" data-active={tab.id === active.id || undefined}>
        <button type="button" role="tab" aria-selected={tab.id === active.id} onClick={() => setLayout(l => ({ ...l, active: tab.id }))}><b>{tab.symbol}</b><span>{tab.timeframe}</span></button>
        <button type="button" className="v4-tab-close" aria-label={t('v2.charts.closeTab', { symbol: tab.symbol })} onClick={() => closeTab(tab.id)}><X size={12} /></button>
      </div>)}
    </div>}
    <div className="v4-chart-bar">
      <input className="v4-symbol" value={symbolText} maxLength={20} aria-label={t('v2.charts.symbol')} onChange={e => setSymbolText(e.target.value)} onFocus={e => e.target.select()} onBlur={applySymbol} onKeyDown={onKey} />
      <button type="button" className="v4-icon-btn" onClick={addTab} aria-label={g('newTab')} title={g('newTab')}><Plus size={15} /></button>
      <div className="v4-seg" role="group" aria-label={t('v2.charts.timeframe')}>
        {TIMEFRAMES.map(tf => <button key={tf} type="button" aria-pressed={active.timeframe === tf} onClick={() => setFrame(tf)}>{tf}</button>)}
      </div>
      <span className="v4-quote" aria-live="off">{last ? <>{last.close}{move != null && <em data-up={move >= 0 || undefined}>{move >= 0 ? '+' : ''}{move.toFixed(2)}%</em>}</> : null}</span>
      <HistoryButtons symbol={active.symbol} lang={lang} />
      <button type="button" className="mt5-tool" aria-pressed={mono} aria-label={g('candleColor')} title={g('candleColor')} onClick={() => setMono(v => !v)}><Palette size={17} /></button>
      {hasClaude && <button type="button" className="mt5-tool" title={c('clearClaude')} aria-label={c('clearClaude')} onClick={() => change(active.symbol, l => l.filter(d => d.by !== 'claude'))}><Eraser size={16} /></button>}
      {strategies.length ? <><select className="mt5-strategy" value={chosen?.id ?? ''} aria-label={c('strategy')} title={c('strategy')} onChange={e => chooseStrategy(e.target.value)}>{strategies.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</select>
        <button type="button" className="v4-ai" disabled={off} onClick={() => window.dispatchEvent(new CustomEvent('claude:analyze-chart', { detail: { symbol: active.symbol, timeframe: active.timeframe === 'M1' ? 'M5' : active.timeframe } }))}><Sparkles size={14} />{c('analyze')}</button></>
        : <button type="button" className="v4-ai is-quiet" onClick={() => window.dispatchEvent(new Event('claude:teach'))}><GraduationCap size={14} />{c('teach')}</button>}
      <button type="button" className="v4-ai is-quiet" onClick={() => window.dispatchEvent(new Event('claude:toggle'))}>{g('claude')}</button>
      <button type="button" className="mt5-tool" aria-expanded={side !== 'off'} aria-label={g(side === 'off' ? 'showPanel' : 'hidePanel')} title={g(side === 'off' ? 'showPanel' : 'hidePanel')} onClick={() => setSide(v => (v === 'off' ? 'guide' : 'off'))}>{side === 'off' ? <PanelRightOpen size={18} /> : <PanelRightClose size={18} />}</button>
    </div>
    <div className="v4-chart-body" data-rail={allTools ? 'all' : 'few'}>
      <ToolRail lang={lang} mode={mode} disabled={off} onMode={pickMode} emoji={emoji} onEmoji={setEmoji} onImage={pickImage} all={allTools} onAll={setAllTools} />
      <div className="v4-chart-canvas">
        {error && <p className="v4-chart-note" role="alert">{t(`v2.charts.errors.${error}`, { defaultValue: t('v2.charts.errors.MT5_BRIDGE_ERROR') })}</p>}
        {!candles.length && !error && <p className="v4-chart-note" role="status">{t('v2.charts.loading')}</p>}
        {candles.length > 0 && <DrawCanvas key={`${active.symbol}:${active.timeframe}`} symbol={active.symbol} candles={candles} interval={timeframeSeconds[active.timeframe]} lang={lang} mode={mode} emoji={emoji} image={image} mono={mono} title={`${name || active.symbol} · ${active.timeframe}`}
          selected={selected} onSelect={setSelected} onMode={pickMode} onSettings={setEditing} onOlder={loadOlder} />}
        {drawing && !edited && <QuickBar key={drawing.id} symbol={active.symbol} drawing={drawing} lang={lang} onSettings={() => setEditing(drawing.id)} onSelect={setSelected} />}
        {(note || storeError || older === 'loading') && <p className="tv-status" role="status">{note || (storeError ? c('saveError') : c('older'))}</p>}
      </div>
      {side !== 'off' && <aside className="tv-side" aria-label={g(side === 'watch' ? 'watch' : 'title')}>
        <div className="tv-side-tabs" role="tablist">{(['guide', 'watch'] as const).map(id => <button key={id} type="button" role="tab" aria-selected={(side === 'watch') === (id === 'watch')} onClick={() => setSide(id)}>{g(id === 'guide' ? 'title' : 'watch')}</button>)}</div>
        {side === 'watch' ? <Watchlist active={active.symbol} lang={lang} onPick={symbol => update({ symbol })} />
          : <AnalysisGuide key={active.symbol} symbol={active.symbol} timeframe={active.timeframe} candles={candles} precision={precision} lang={lang} mode={mode} disabled={off} onTimeframe={setFrame} onMode={pickMode} />}
      </aside>}
    </div>
    {allTools && <FavouriteBar lang={lang} mode={mode} disabled={off} onMode={pickMode} onImage={pickImage} />}
    {edited && <SettingsDialog key={edited.id} symbol={active.symbol} drawing={edited} lang={lang} precision={precision} onClose={closeSettings} />}
  </div>;
}

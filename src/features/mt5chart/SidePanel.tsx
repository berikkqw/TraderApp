import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, ChevronLeft, ChevronRight, ListPlus, Minus, MoveHorizontal, PencilRuler, Plus, RotateCcw, Sparkles, Square, X } from 'lucide-react';
import type { Candle, ChartTimeframe } from '../../../shared/charts';
import { lotSize } from '../../domain/simpleLot';
import { presets } from '../v2/LotPage';
import { todayIso } from '../v2/common';
import { averageRange, findLevels, readTrend, riskReward, type Trend } from './analysis';
import { fmtPrice } from './geometry';
import { guideText, type GuideKey } from './guideTexts';
import { drawingId, type Drawing, type Lang, type Mode } from './model';
import { toolStyle, useDrawingStore } from './store';

const memory = {
  get<T>(key: string, fallback: T): T { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v) as T; } catch { return fallback; } },
  set(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Convenience only. */ } },
};
export interface Guide { day: string; step: number; trend: Trend | null; idea: 'up' | 'down' | 'wait' | null; saved: boolean }
const fresh = (): Guide => ({ day: todayIso(), step: 1, trend: null, idea: null, saved: false });
const loadGuide = (symbol: string): Guide => { const g = memory.get<Partial<Guide> | null>(`guide.${symbol}`, null); return g?.day === todayIso() && typeof g.step === 'number' && g.step >= 1 && g.step <= 5 ? { ...fresh(), ...g } : fresh(); };
/** Which timeframe each step is read on: from the big picture down to the entry. */
const stepFrame: Partial<Record<number, ChartTimeframe>> = { 1: 'H4', 2: 'H1', 4: 'M15' };
const EMPTY: Drawing[] = [];

interface GuideProps { symbol: string; timeframe: ChartTimeframe; candles: Candle[]; precision: number; lang: Lang; mode: Mode; disabled: boolean; onTimeframe(tf: ChartTimeframe): void; onMode(mode: Mode): void }

/** Walks the user through one analysis: trend, levels, scenario, entry with stop and target, saved plan. */
export function AnalysisGuide({ symbol, timeframe, candles, precision, lang, mode, disabled, onTimeframe, onMode }: GuideProps) {
  const t = guideText(lang), [guide, setGuide] = useState(() => loadGuide(symbol));
  const list = useDrawingStore(s => s.books[symbol]?.list) ?? EMPTY, change = useDrawingStore(s => s.change);
  const [note, setNote] = useState(''), [plan, setPlan] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const [money, setMoney] = useState(() => memory.get('guide.money', { deposit: '', risk: '1' }));
  const patch = useCallback((next: Partial<Guide>) => setGuide(g => ({ ...g, ...next })), []);
  useEffect(() => memory.set(`guide.${symbol}`, guide), [symbol, guide]);
  useEffect(() => memory.set('guide.money', money), [money]);
  useEffect(() => {
    if (money.deposit) return;
    void window.desktop.invoke('accounts:list', undefined).then(s => { const a = s.accounts.find(x => x.source === 'mt5' && x.brokerBalanceMinor != null && x.currency === 'USD'); if (a) setMoney(m => (m.deposit ? m : { ...m, deposit: String(a.brokerBalanceMinor! / 100) })); }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  function go(step: number) {
    patch({ step, saved: false }); setNote(''); setPlan(null); setFailed(false); onMode('cursor');
    const tf = stepFrame[step]; if (tf && !(step === 4 && guide.idea === 'wait')) onTimeframe(tf);
  }
  function restart() { setGuide(fresh()); setNote(''); setPlan(null); onMode('cursor'); onTimeframe('H4'); }

  const onH4 = timeframe === 'H4', facts = useMemo(() => (onH4 ? readTrend(candles) : null), [onH4, candles]);
  const price = candles[candles.length - 1]?.close ?? null, p = (v: number) => fmtPrice(v, precision);
  const marked = list.filter(d => ['hray', 'horizontal', 'rect'].includes(d.tool) && !d.hidden);
  const prices = marked.flatMap(d => (d.tool === 'rect' ? [Math.max(...d.points.map(x => x.price)), Math.min(...d.points.map(x => x.price))] : [d.points[0]!.price]));
  const above = price == null ? undefined : prices.filter(v => v > price).sort((a, b) => a - b)[0], below = price == null ? undefined : prices.filter(v => v <= price).sort((a, b) => b - a)[0];
  const tool = guide.idea === 'down' ? 'short' : 'long', position = [...list].reverse().find(d => d.tool === tool && !d.by);
  const [entry, target, stop] = position ? position.points.map(x => x.price) as [number, number, number] : [];
  const rr = entry !== undefined ? riskReward(entry, target!, stop!) : null;
  const preset = presets.find(x => symbol.startsWith(x.symbol)), number = (v: string) => (v.trim() ? Number(v.replace(',', '.')) : NaN);
  const lot = preset && entry !== undefined ? lotSize({ balance: number(money.deposit), risk: number(money.risk), entry, stop: stop!, contract: preset.contract, quoteIsUsd: preset.quoteIsUsd, commission: 0 }) : null;

  function autoLevels() {
    const gap = averageRange(candles, 50) * 0.6;
    const found = findLevels(candles).filter(l => !prices.some(v => Math.abs(v - l.price) < gap));
    if (!found.length) { setNote(t('autoNone')); return; }
    const drawings: Drawing[] = found.map(l => ({ id: drawingId(), tool: 'hray', points: [{ time: l.time, price: Number(l.price.toFixed(precision)) }], style: { ...toolStyle('hray'), text: t('touches', { n: l.touches }) } }));
    change(symbol, old => [...old, ...drawings]); setNote(t('autoDone', { n: found.length }));
  }
  const summary = () => [
    `${symbol}`,
    ...(guide.trend ? [`${t('pTrend')}: ${t(guide.trend)}`] : []),
    ...(above !== undefined || below !== undefined ? [`${t('pLevels')}: ${[above, below].filter(v => v !== undefined).map(v => p(v!)).join(', ')}`] : []),
    ...(guide.idea ? [`${t('pIdea')}: ${t(guide.idea === 'up' ? 'ideaUp' : guide.idea === 'down' ? 'ideaDown' : 'ideaWait')}`] : []),
    ...(guide.idea === 'wait' ? [t('pWait')] : entry !== undefined ? [t('pPlan', { e: p(entry), s: p(stop!), t: p(target!), r: rr?.toFixed(1) ?? '—' }) + (lot ? `, ${t('lot').toLowerCase()} ${lot.lots.toFixed(2)}` : '')] : []),
  ].join('\n');
  const text = plan ?? summary();
  async function save() {
    setFailed(false); const date = todayIso();
    try {
      const r = await window.desktop.invoke('workspace:notes', { month: date.slice(0, 7) }); if (!r.ok) throw new Error();
      const old = r.value.find(n => n.date === date)?.text, saved = await window.desktop.invoke('workspace:note-save', { date, text: `${old ? `${old}\n\n` : ''}${text.trim()}`.slice(0, 20000) });
      if (!saved.ok) throw new Error(); setPlan(text); patch({ saved: true });
    } catch { setFailed(true); }
  }
  const choice = <K extends string>(value: K | null, items: [K, GuideKey, React.ReactNode][], pick: (v: K) => void) => <div className="guide-choice" role="group">{items.map(([id, label, icon]) => <button key={id} type="button" data-kind={id} aria-pressed={value === id} onClick={() => pick(id)}>{icon}<span>{t(label)}</span></button>)}</div>;
  const row = (label: string, value: string) => <div className="guide-row"><span>{label}</span><b>{value}</b></div>;
  const done = [guide.trend !== null, marked.length > 0, guide.idea !== null, guide.idea === 'wait' || rr !== null, guide.saved];

  return <div className="guide" data-testid="analysis-guide">
    <ol className="guide-steps">{done.map((ok, i) => <li key={i}><button type="button" aria-current={guide.step === i + 1 ? 'step' : undefined} data-done={ok || undefined} aria-label={`${t('step', { n: i + 1 })}: ${t(`s${i + 1}` as GuideKey)}`} title={t(`s${i + 1}` as GuideKey)} onClick={() => go(i + 1)}>{ok && guide.step !== i + 1 ? <Check size={13} /> : i + 1}</button></li>)}</ol>
    <div className="guide-body">
      <h3>{t(`s${guide.step}` as GuideKey)}</h3><p>{t(guide.step === 4 && guide.idea === 'wait' ? 'wait4' : `s${guide.step}b` as GuideKey)}</p>
      {guide.step === 1 && <>
        {!onH4 && <button type="button" className="guide-soft" onClick={() => onTimeframe('H4')}>H4</button>}
        {choice(guide.trend, [['up', 'up', <ArrowUpRight size={17} />], ['down', 'down', <ArrowDownRight size={17} />], ['flat', 'flat', <MoveHorizontal size={17} />]], v => patch({ trend: v }))}
        {guide.trend && onH4 && <section className="guide-facts"><h4>{t('facts')}</h4>{!candles.length ? <p>{t('loading')}</p> : !facts ? <p>{t('noFacts')}</p> : <>
          {row(t('highs'), `${p(facts.highs[0])} → ${p(facts.highs[1])}`)}{row(t('lows'), `${p(facts.lows[0])} → ${p(facts.lows[1])}`)}
          <p data-ok={facts.trend === guide.trend || undefined}>{facts.trend === guide.trend ? t('same') : t('other', { t: t(facts.trend).toLowerCase() })}</p></>}</section>}
      </>}
      {guide.step === 2 && <>
        <div className="guide-tools">
          <button type="button" disabled={disabled} aria-pressed={mode === 'hray'} onClick={() => onMode(mode === 'hray' ? 'cursor' : 'hray')}><Minus size={16} />{t('drawLevel')}</button>
          <button type="button" disabled={disabled} aria-pressed={mode === 'rect'} onClick={() => onMode(mode === 'rect' ? 'cursor' : 'rect')}><Square size={15} />{t('drawZone')}</button>
          <button type="button" disabled={disabled} onClick={autoLevels}><Sparkles size={15} />{t('auto')}</button>
        </div>
        {note && <p className="guide-note" role="status">{note}</p>}
        <section className="guide-facts">{row(t('drawn', { n: marked.length }), '')}</section>
      </>}
      {guide.step === 3 && <>
        <section className="guide-facts">{row(t('above'), above === undefined ? t('none') : p(above))}{price != null && row(symbol, p(price))}{row(t('below'), below === undefined ? t('none') : p(below))}</section>
        {choice(guide.idea, [['up', 'ideaUp', <ArrowUpRight size={17} />], ['down', 'ideaDown', <ArrowDownRight size={17} />], ['wait', 'ideaWait', <Minus size={17} />]], v => patch({ idea: v }))}
        {(guide.idea === 'up' && guide.trend === 'down' || guide.idea === 'down' && guide.trend === 'up') && <p className="guide-note" role="status">{t('against')}</p>}
        {guide.trend === 'flat' && <p className="guide-note">{t('range')}</p>}
      </>}
      {guide.step === 4 && guide.idea !== 'wait' && <>
        <div className="guide-tools"><button type="button" disabled={disabled} aria-pressed={mode === tool} onClick={() => onMode(mode === tool ? 'cursor' : tool)}><PencilRuler size={15} />{t(mode === tool ? 'placing' : 'place')}</button></div>
        {entry !== undefined && <section className="guide-facts">{row(t('entry'), p(entry))}{row(t('target'), p(target!))}{row(t('stop'), p(stop!))}{row(t('rr'), rr?.toFixed(1) ?? '—')}
          {rr !== null && <p data-ok={rr >= 1.5 || undefined}>{rr >= 1.5 ? t('rrOk', { n: rr.toFixed(1) }) : t('rrLow')}</p>}</section>}
        {entry !== undefined && (preset ? <div className="guide-money">
          <label><span>{t('deposit')}</span><input inputMode="decimal" value={money.deposit} onChange={e => setMoney(m => ({ ...m, deposit: e.target.value }))} /></label>
          <label><span>{t('risk')}</span><input inputMode="decimal" value={money.risk} onChange={e => setMoney(m => ({ ...m, risk: e.target.value }))} /></label>
          <div><span>{t('lot')}</span><strong>{lot ? lot.lots.toFixed(2) : '—'}</strong></div></div> : <p className="guide-note">{t('lotNone')}</p>)}
      </>}
      {guide.step === 5 && <>
        <textarea rows={8} value={text} maxLength={4000} aria-label={t('s5')} onChange={e => { setPlan(e.target.value); if (guide.saved) patch({ saved: false }); }} />
        <button type="button" className="guide-main" disabled={guide.saved || !text.trim()} onClick={() => void save()}>{guide.saved ? <Check size={15} /> : null}{t('save')}</button>
        {(guide.saved || failed) && <p className="guide-note" role="status">{t(guide.saved ? 'saved' : 'saveFail')}</p>}
        <small>{t('own')}</small>
      </>}
    </div>
    <footer className="guide-foot">
      <button type="button" className="guide-soft" disabled={guide.step === 1} onClick={() => go(guide.step - 1)}><ChevronLeft size={15} />{t('back')}</button>
      {guide.step < 5 ? <button type="button" className="guide-main" onClick={() => go(guide.step + 1)}>{t('next')}<ChevronRight size={15} /></button> : <button type="button" className="guide-soft" onClick={restart}><RotateCcw size={14} />{t('restart')}</button>}
    </footer>
  </div>;
}

type Quote = { price: number; change: number } | 'none';
/** Instruments with live MT5 prices; a click opens one on the chart. */
export function Watchlist({ active, lang, onPick }: { active: string; lang: Lang; onPick(symbol: string): void }) {
  const t = guideText(lang), [symbols, setSymbols] = useState<string[]>(() => { const s = memory.get<unknown>('charts.watch', null); return Array.isArray(s) ? s.filter((x): x is string => typeof x === 'string').slice(0, 20) : ['XAUUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'BTCUSD']; });
  const [quotes, setQuotes] = useState<Record<string, Quote>>({}), [input, setInput] = useState('');
  useEffect(() => memory.set('charts.watch', symbols), [symbols]);
  useEffect(() => {
    let live = true, timer = 0;
    // One request at a time, so the open chart keeps its own live updates.
    const run = async () => {
      for (const symbol of symbols) {
        const r = await window.desktop.invoke('mt5:candles', { symbol, timeframe: 'D1', bars: 50 }).catch(() => null); if (!live) return;
        if (r?.ok) { const c = r.value.candles, last = c[c.length - 1], prev = c[c.length - 2]; if (last && prev) setQuotes(q => ({ ...q, [symbol]: { price: last.close, change: (last.close / prev.close - 1) * 100 } })); }
        else if (r?.error === 'MT5_SYMBOL_NOT_FOUND') setQuotes(q => ({ ...q, [symbol]: 'none' }));
      }
      if (live) timer = window.setTimeout(() => void run(), 5000);
    };
    void run(); return () => { live = false; window.clearTimeout(timer); };
  }, [symbols]);
  function add(e: FormEvent) { e.preventDefault(); const s = input.trim().toUpperCase(); if (!/^[A-Z0-9][A-Z0-9._#-]{1,19}$/.test(s)) return; setSymbols(l => (l.includes(s) ? l : [...l, s].slice(0, 20))); setInput(''); }
  return <div className="watch" data-testid="chart-watchlist">
    <ul>{symbols.map(s => { const q = quotes[s]; return <li key={s} data-active={s === active || undefined}>
      <button type="button" onClick={() => onPick(s)}><b>{s}</b>{q === 'none' ? <em>{t('badSymbol')}</em> : q ? <><span>{String(Number(q.price.toPrecision(10)))}</span><i data-up={q.change >= 0 || undefined}>{q.change >= 0 ? '+' : ''}{q.change.toFixed(2)}%</i></> : <span>…</span>}</button>
      <button type="button" className="watch-remove" aria-label={t('removeSymbol', { s })} title={t('removeSymbol', { s })} onClick={() => setSymbols(l => l.filter(x => x !== s))}><X size={13} /></button></li>; })}</ul>
    <form onSubmit={add}><ListPlus size={15} /><input value={input} maxLength={20} placeholder={t('addSymbol')} aria-label={t('addSymbol')} onChange={e => setInput(e.target.value)} /><button type="submit" disabled={!input.trim()} aria-label={t('addSymbol')}><Plus size={15} /></button></form>
    <p>{t('listHint')}</p>
  </div>;
}

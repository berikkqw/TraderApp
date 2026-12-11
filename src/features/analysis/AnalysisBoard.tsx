import { H1_M5_PROFILE, H1_M5_STRATEGY_ID, H1_M5_NAME, signalModelLabel } from '../../../shared/strategyPresets';
import { useSignalObservation } from './useSignalObservation';
import { isConfirmedEntry } from '../../domain/confirmedEntry';
import { SignalArchive } from './SignalArchive';
import { BackgroundNotifications } from './BackgroundNotifications';
import type { SignalArchiveInput } from '../../../shared/signalArchive';
import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import { Archive, History, Info, Layers3, Settings2, Send, Bell, BellOff, Plus, RotateCw, Trash2, FlaskConical } from 'lucide-react';
import { TrendTimeMachine } from './TrendTimeMachine';
import { Button, Card, Select, Modal } from '../../components/ui';
import type { AnalysisContext } from '../../../shared/analysis';
import { chartTimeframes, timeframeSeconds, type ChartTimeframe, type MarketSelection, type MarketSymbol } from '../../../shared/charts';
import { strategyText } from '../../../shared/strategies';
import { useMarketData } from '../chart/useMarketData';
import { ChartErrorNotice } from '../chart/common';
import { useAnalysis } from './useAnalysis';
import { AnalysisPercentage } from './AnalysisMetrics';
import { StrategyContext } from './StrategyContext';
import { useAppStore } from '../../store/app';
import { defaultConfirmation, EntrySequenceTracker, type EntryEvent, type EntryProgress } from '../../domain/entrySequence';
import { SignalAudio } from './signalAudio';
import type { StrategyAnalysisResult } from '../../../shared/analysisEngine';
import { signalQuality } from '../../domain/signalQuality';
import { useAssistant } from '../../store/assistant';
import { Ict2Monitor } from './Ict2Monitor';
import { PriceLevels } from '../../components/PriceLevels';
import { TelegramSettings } from './TelegramSettings';
import { canAddCard, cardsPerMarket, parseWatchlist, watchlistKey, watchStrategies, withWatchProfile, type Watch } from './watchlist';
import { newsBlackouts } from '../../domain/newsBlackout';
import type { NewsBlackout } from '../../domain/strategyAnalyzer';

function confirmationFor(card: Watch) {
  return card.confirmation && chartTimeframes.includes(card.confirmation) && timeframeSeconds[card.confirmation] < timeframeSeconds[card.timeframe]
    ? card.confirmation : defaultConfirmation[card.timeframe];
}
function readCards(): Watch[] {
  try { return parseWatchlist(localStorage.getItem(watchlistKey)); } catch { return parseWatchlist(null); }
}
export function AnalysisBoard() {
  const { t } = useTranslation();
  const [cards, setCards] = useState(readCards);
  const [panel, setPanel] = useState<'sound'|'archive'|'history'|'help'|'models'|'telegram'|'timeMachine'|null>(null);
  const [context, setContext] = useState<AnalysisContext | null>(null);
  const [error, setError] = useState(false);
  const [selection, setSelection] = useState<Omit<Watch,'id'>>(withWatchProfile({provider:'binance',symbol:'BTCUSDT',timeframe:'H1'},H1_M5_PROFILE));
  const [symbols, setSymbols] = useState<MarketSymbol[]>([]);
  const [sound, setSound] = useState(() => { try { return localStorage.getItem('analysis.sound') === 'true'; } catch { return false; } });
  const [volume, setVolume] = useState(() => { try { const v = Number(localStorage.getItem('analysis.volume') ?? '.5'); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : .5; } catch { return .5; } });
  const [audioError, setAudioError] = useState(false);
  const [alerts, setAlerts] = useState<{ id: string; text: string; time: number }[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [archiveRevision,setArchiveRevision]=useState(0),[archiveError,setArchiveError]=useState(false);
  const archiveQueue=useRef<SignalArchiveInput[]>([]),archiveBusy=useRef(false);
  async function flushArchive(){
    if(archiveBusy.current||!archiveQueue.current.length)return;
    archiveBusy.current=true;
    try{while(archiveQueue.current.length){const result=await window.desktop.invoke('signals:record',archiveQueue.current[0]);if(!result.ok)throw new Error(result.error);archiveQueue.current.shift();setArchiveRevision(n=>n+1);}setArchiveError(false);}catch{setArchiveError(true);}finally{archiveBusy.current=false;}
  }
  useEffect(()=>{const timer=window.setInterval(()=>void flushArchive(),15000);return()=>window.clearInterval(timer);},[]);
  const audio = useRef(new SignalAudio());
  const page = useAppStore(s => s.page);
  const setPage = useAppStore(s => s.setPage);
  useEffect(() => {
    let active = true, pending = false;
    async function refresh() {
      if (pending) return; pending = true;
      try { const r = await window.desktop.invoke('analysis:context', undefined); if (active) { if (r.ok) { setContext(old => JSON.stringify(old) === JSON.stringify(r.value) ? old : r.value); setError(false); } else setError(true); } }
      catch { if (active) setError(true); } finally { pending = false; }
    }
    void refresh(); const timer = window.setInterval(() => void refresh(), 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [page]);
  useEffect(() => { let active = true; setSymbols([]); void window.desktop.invoke('chart:symbols', { provider: selection.provider }).then(r => { if (active && r.ok) setSymbols(r.value); }).catch(() => {}); return () => { active = false; }; }, [selection.provider]);
  useEffect(() => { try { localStorage.setItem(watchlistKey, JSON.stringify(cards)); } catch { /* Session-only if storage is unavailable. */ } }, [cards]);
  useEffect(() => () => audio.current.dispose(), []);
  useEffect(() => { try { localStorage.setItem('analysis.sound', String(sound)); localStorage.setItem('analysis.volume', String(volume)); } catch { /* Session preference. */ } }, [sound, volume]);
  useEffect(() => {
    if (!sound) return;
    const unlock = () => { void audio.current.unlock().then(() => setAudioError(false)).catch(() => setAudioError(true)); };
    window.addEventListener('pointerdown', unlock, { once: true }); window.addEventListener('keydown', unlock, { once: true });
    return () => { window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  }, [sound]);
  useEffect(() => { if (!toast) return; const timer = window.setTimeout(() => setToast(null), 12_000); return () => window.clearTimeout(timer); }, [toast]);
  async function ring(card: Watch, events: EntryEvent[]) {
    const confirmation=confirmationFor(card);
    if(confirmation){archiveQueue.current.push({provider:card.provider,symbol:card.symbol,timeframe:card.timeframe,confirmation,events});void flushArchive();}
    try{const gate=await window.desktop.invoke('risk:gate',undefined);if(!gate.ok||gate.value.blocked)return;}catch{return;}
    const grouped = (['zone', 'sweep', 'entry'] as const).flatMap(stage => {
      const matches = events.filter(e => e.stage === stage);
      if (!matches.length) return [];
      const models = [...new Set(matches.map(e => `${signalModelLabel(e.strategyId,e.analyzerId)} ${e.zone?.direction.toUpperCase()}`))].join(', ');
      const levels = [...new Set(matches.map(e => stage === 'entry' ? `${t('sequence.reference')}: ${e.entry} · SL ${e.stopLoss} · TP ${e.takeProfit}`
        : stage === 'zone' ? `${e.zone?.low}–${e.zone?.high}` : `${e.liquidity}`))].join('; ');
      const text = `${card.symbol} · ${card.timeframe} → ${confirmationFor(card)} · ${models} · ${t(`sequence.${stage}`)} · ${levels}`;
      if (sound && matches.some(isConfirmedEntry)) void audio.current.play(volume, false, stage).then(() => setAudioError(false)).catch(() => setAudioError(true));
      return [{ id: crypto.randomUUID(), text, time: matches.at(-1)!.time * 1000 }];
    });
    if (grouped.length) { setAlerts(old => [...grouped.reverse(), ...old].slice(0, 30)); if(events.some(isConfirmedEntry))setToast(grouped[0].text); }
  }
  return <section className="mt-7 space-y-5">
    {toast && createPortal(<div role="status" className="signal-toast"><Bell size={18}/><button onClick={() => { setPage('analysis'); setToast(null); }}>{toast}</button><button aria-label={t('monitor.dismiss')} onClick={() => setToast(null)}>×</button></div>, document.body)}
    <div className="flex flex-wrap justify-between gap-3"><h2 className="text-xl font-semibold">{t('watch.title')}</h2><div className="flex gap-2"><Button title={t('analysis.soundAlerts')} aria-label={t('analysis.soundAlerts')} aria-pressed={sound} onClick={async () => { if (sound) { setSound(false); return; } try { await audio.current.play(volume, true); setSound(true); setAudioError(false); } catch { setAudioError(true); } }}>{sound ? <Bell size={16}/> : <BellOff size={16}/>}</Button><Button title={t('navigation.strategies')} aria-label={t('navigation.strategies')} onClick={() => setPage('strategies')}><Layers3 size={16}/></Button>{([{id:'telegram',Icon:Send,label:'Telegram'},{id:'sound',Icon:Settings2,label:t('monitor.volume')},{id:'archive',Icon:Archive,label:t('automation.archive')},{id:'history',Icon:History,label:t('monitor.history')},{id:'help',Icon:Info,label:t('monitor.help')},{id:'models',Icon:Layers3,label:t('analysisDesk.modelSettings')},{id:'timeMachine',Icon:FlaskConical,label:t('timeMachine.button')}] as const).map(item=><Button key={item.id} title={item.label} aria-label={item.label} data-testid={`analysis-tool-${item.id}`} onClick={()=>setPanel(item.id)}><item.Icon size={16}/></Button>)}</div></div>
    {panel==='telegram'&&page==='analysis'&&<Modal title="Telegram" onClose={()=>setPanel(null)}><TelegramSettings/></Modal>}
    {audioError && <p role="alert" className="text-sm text-warning">{t('monitor.audioError')}</p>}
    <Card className="analysis-add-market flex flex-wrap items-end gap-3 p-5">
      <label>{t('navigation.strategies')}<Select data-testid="watch-profile" value={selection.profile??'custom'} onChange={e=>setSelection(withWatchProfile(selection,e.target.value))}><option value={H1_M5_PROFILE}>{H1_M5_NAME}</option><option value="custom">{t('sequence.otherStrategies')}</option></Select></label>
      <label>{t('chart.provider')}<Select value={selection.provider} onChange={e => setSelection({ ...selection, provider: e.target.value as MarketSelection['provider'], symbol: e.target.value === 'forex' ? 'EURUSD' : 'BTCUSDT' })}><option value="binance">Binance · Crypto</option><option value="forex">Forex · Twelve Data</option></Select></label>
      <label>{t('chart.instrument')}<Select value={selection.symbol} onChange={e => setSelection({ ...selection, symbol: e.target.value })}>{!symbols.some(s => s.symbol === selection.symbol) && <option>{selection.symbol}</option>}{symbols.map(s => <option key={s.symbol}>{s.symbol}</option>)}</Select></label>
      <label>{t('chart.timeframe')}<Select disabled={selection.profile===H1_M5_PROFILE} value={selection.timeframe} onChange={e => setSelection({ ...selection, timeframe: e.target.value as MarketSelection['timeframe'] })}>{chartTimeframes.map(f => <option key={f}>{f}</option>)}</Select></label>
      <Button disabled={!canAddCard(cards, selection)} title={t(cards.filter(c => c.provider === selection.provider).length >= cardsPerMarket ? 'watch.marketFull' : 'watch.add')} onClick={() => setCards(old => canAddCard(old, selection) ? [...old, { ...selection, id: crypto.randomUUID() }] : old)}><Plus size={16}/>{t('watch.add')}</Button>
      <div className="ml-auto flex gap-3 self-center text-xs text-muted" data-testid="watch-capacity" aria-live="polite" title={t('watch.capacityHint')}><span>{t('watch.crypto')} {cards.filter(c => c.provider === 'binance').length}/{cardsPerMarket}</span><span>Forex {cards.filter(c => c.provider === 'forex').length}/{cardsPerMarket}</span></div>
    </Card>
    {error && <p role="alert">{t('analysis.workerError')}</p>}
    {!context && !error && <p>{t('analysis.loading')}</p>}
    <div className="grid items-start gap-4 md:grid-cols-2 2xl:grid-cols-3">{context && cards.map(card => <WatchCard key={`${card.id}:${card.timeframe}:${confirmationFor(card)}:${card.profile??'custom'}`} card={card} context={context} ring={ring} canUseCustom={canAddCard(cards.filter(c=>c.id!==card.id),withWatchProfile(card,'custom'))} canUseH1={canAddCard(cards.filter(c=>c.id!==card.id),withWatchProfile(card,H1_M5_PROFILE))} changeProfile={profile=>setCards(old=>{const next=withWatchProfile(card,profile);return canAddCard(old.filter(c=>c.id!==card.id),next)?old.map(c=>c.id===card.id?next:c):old;})} changeConfirmation={confirmation => setCards(old => old.map(c => c.id === card.id ? { ...c, confirmation } : c))} remove={() => setCards(cards.filter(c => c.id !== card.id))}/>)}</div>
    {context?.strategies.some(s=>s.config.analyzerId==='ict2') && <div className="grid gap-4 md:grid-cols-2">{cards.filter((c,i)=>cards.findIndex(other=>other.provider===c.provider&&other.symbol===c.symbol)===i).map(card=><Ict2Monitor key={`${card.provider}:${card.symbol}`} market={card} context={context} onEvents={events=>ring({...card,timeframe:'M15',confirmation:'M5'},events)}/>)}</div>}
    {panel==='sound'&&page==='analysis'&&<Modal title={t('analysis.soundAlerts')} onClose={()=>setPanel(null)}><div className="space-y-3">
    <div className="flex flex-wrap items-center gap-4 text-xs text-muted"><span>● {t('monitor.background')}</span><label className="flex items-center gap-2">{t('monitor.volume')}<input aria-label={t('monitor.volume')} type="range" min="0" max="1" step=".05" value={volume} onChange={e => setVolume(Number(e.target.value))}/></label><Button onClick={() => void audio.current.play(volume, true).then(() => setAudioError(false)).catch(() => setAudioError(true))}>{t('monitor.test')}</Button></div>

    <BackgroundNotifications />
    </div></Modal>}
    {panel==='help'&&page==='analysis'&&<Modal title={t('monitor.help')} onClose={()=>setPanel(null)}><p className="mt-2">{t('monitor.scope')}</p><p>{t('sequence.help')}</p><p>{t('analysis.disclaimer')}</p></Modal>}
    {panel==='history'&&page==='analysis'&&<Modal title={t('monitor.history')} onClose={()=>setPanel(null)}>{alerts.length ? alerts.map(a => <p key={a.id} className="mt-2">{new Date(a.time).toLocaleTimeString()} · {a.text}</p>) : <p className="mt-2">{t('analysis.noSignal')}</p>}</Modal>}
    {archiveError&&<p role="alert" className="text-warning">{t('automation.pendingSave')}</p>}
    {panel==='archive'&&page==='analysis'&&<Modal title={t('automation.archive')} onClose={()=>setPanel(null)} className="max-w-4xl"><SignalArchive revision={archiveRevision} expanded/></Modal>}
    {context && panel==='timeMachine' && page==='analysis' && <Modal title={t('timeMachine.title')} onClose={()=>setPanel(null)} className="max-w-4xl"><TrendTimeMachine sessions={context.sessions}/></Modal>}
    {context && panel==='models' && page==='analysis' && <Modal title={t('analysisDesk.modelSettings')} onClose={()=>setPanel(null)}><div className="mt-3 space-y-2">{context.strategies.map(item => <label key={item.strategy.id} className="flex items-center justify-between gap-4"><span>{item.strategy.name}</span><Select disabled={saving||item.strategy.id===H1_M5_STRATEGY_ID} value={item.config.analyzerId ?? ''} onChange={async e => {
      setSaving(true); setError(false);
      try { const result = await window.desktop.invoke('analysis:configure', { strategyId: item.strategy.id, analyzerId: (e.target.value || null) as 'smc' | 'ict' | 'ict2' | 'snr' | 'trend' | null, expectedRevision: item.config.revision }); if (result.ok) setContext(old => old && ({ ...old, strategies: old.strategies.map(s => s.strategy.id === item.strategy.id ? { ...s, config: result.value } : s) })); else setError(true); } catch { setError(true); } finally { setSaving(false); }
    }}><option value="">{t('analysis.unbound')}</option><option value="smc">SMC</option><option value="ict">ICT</option><option value="ict2">ICT 2</option><option value="snr">SNR</option><option value="trend">Trend Pullback</option></Select></label>)}</div></Modal>}
  </section>;
}
function WatchCard({ card, context, ring, remove, changeConfirmation, changeProfile, canUseH1, canUseCustom }: { card: Watch; context: AnalysisContext; changeProfile:(profile:string)=>void; canUseH1:boolean; canUseCustom:boolean; ring: (card: Watch, events: EntryEvent[]) => void; remove: () => void; changeConfirmation: (tf: ChartTimeframe) => void }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage === 'kk' ? 'kk' : i18n.resolvedLanguage === 'en' ? 'en' : 'ru';
  const [back, setBack] = useState(false), [retry, setRetry] = useState(0), [notice, setNotice] = useState(false);
  useEffect(() => window.desktop.onDesktopEvent(event => {
    if (event === 'resume') setRetry(value => value + 1);
  }), []);
  const data = useMarketData(card, retry);
  const confirmation = confirmationFor(card);
  const lowerData = useMarketData({ ...card, timeframe: confirmation ?? 'M1' }, retry, confirmation !== null);
  useSignalObservation({...card,timeframe:confirmation??'M1'},lowerData);
  const [progress, setProgress] = useState<EntryProgress[]>([]);
  const [blackouts, setBlackouts] = useState<NewsBlackout[]>([]);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const day = (offset: number) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);
        const result = await window.desktop.invoke('news:list', { dateFrom: day(-1), dateTo: day(2) });
        if (!alive || !result.ok) return;
        const next = newsBlackouts(result.value.events, card.symbol);
        setBlackouts(old => JSON.stringify(old) === JSON.stringify(next) ? old : next);
      } catch { /* News is an optional filter; analysis continues without it. */ }
    };
    void load(); const timer = window.setInterval(() => void load(), 30 * 60_000);
    return () => { alive = false; window.clearInterval(timer); };
  }, [card.symbol]);
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => { const timer = window.setInterval(() => setNow(Date.now() / 1000), 15_000); return () => window.clearInterval(timer); }, []);
  const input = useMemo(() => data.closedCandles.length ? { selection: card, candles: data.closedCandles.slice(-500), sessions: context.sessions, strategies: watchStrategies(card, context.strategies, blackouts) } : null, [card, data.closedCandles, context, blackouts]);
  const engine = useAnalysis(input);
  useEffect(() => {
    if (!engine.error) return;
    const timer = window.setTimeout(() => { engine.retry(); }, 60_000);
    return () => window.clearTimeout(timer);
  }, [engine.error, engine.retry]);
  const tracker = useRef(confirmation ? new EntrySequenceTracker(card.timeframe, confirmation) : null);
  const ringRef = useRef(ring); ringRef.current = ring;
  useEffect(() => {
    if (!engine.result || data.status !== 'live' || data.error || lowerData.status !== 'live' || lowerData.error || !tracker.current) return;
    const update = tracker.current.update(engine.result.strategies, lowerData.closedCandles, Date.now() / 1000, context.sessions);
    setProgress(update.progress);
    if (update.events.length) { setNotice(update.events.some(e=>e.stage==='entry')); ringRef.current(card, update.events); }
  }, [engine.result, data.status, data.error, lowerData.status, lowerData.error, lowerData.closedCandles, card, now, context.sessions]);
  const rows = engine.result?.strategies ?? [];
  const rr = (row: StrategyAnalysisResult) => {
    const s = row.selectedSignal; if (!s || s.entry === s.stopLoss) return '—';
    return `1:${(Math.abs(s.takeProfit - s.entry) / Math.abs(s.entry - s.stopLoss)).toFixed(2)}`;
  };
  const unavailable = Boolean(data.error || engine.error || data.status !== 'live'
    || !data.closedCandles.length || now - (data.closedCandles.at(-1)!.time + timeframeSeconds[card.timeframe]) > timeframeSeconds[card.timeframe] * 2 + 120
    || (confirmation && (lowerData.error || lowerData.status !== 'live'
    || !lowerData.closedCandles.length || now - (lowerData.closedCandles.at(-1)!.time + timeframeSeconds[confirmation]) > timeframeSeconds[confirmation] * 2 + 120)));
  const flip = () => { setBack(!back); setNotice(false); };
  useEffect(() => {
    const detail = JSON.stringify({ confirmation, lowerClosedAt: lowerData.closedCandles.at(-1)?.time ?? null,
      sequences: progress.slice(0, 12), rawAnalysis: engine.result?.strategies.slice(0, 12).map(r => ({ strategyId: r.strategyId, analyzerId: r.analyzerId,
        error: r.error, signal: r.selectedSignal, stats: r.stats, overlays: r.currentAnalysis?.overlays.slice(-6) })) });
    useAssistant.getState().setWatch(card.id, { symbol: card.symbol, timeframe: card.timeframe, provider: card.provider,
      available: !unavailable, asOf: engine.result?.asOf ?? null, details: detail.length <= 6000 ? detail : JSON.stringify({ confirmation, sequences: progress.slice(0, 8), rawAnalysisOmitted: true }).slice(0, 6000) });
  }, [card, confirmation, progress, engine.result, unavailable, lowerData.closedCandles]);
  useEffect(() => () => useAssistant.getState().setWatch(card.id, null), [card.id]);
  return <article className={`watch-card signal-card ${back ? 'watch-back is-flipped' : ''}`} data-testid="signal-card" data-provider={card.provider} data-symbol={card.symbol} data-asof={engine.result?.asOf ?? ''}>
    <div className="signal-card-rotor">
      <div className="signal-face signal-front" inert={back} aria-hidden={back}>
        <header className="flex items-center justify-between gap-2"><button type="button" className="text-left" onClick={flip}><span className="text-[10px] tracking-widest text-muted">{card.provider.toUpperCase()} · {card.timeframe}</span><h3 className="mt-1 text-xl font-semibold">{card.symbol}</h3></button><div className="flex gap-1"><Button aria-label={t('chart.refresh')} onClick={() => { setRetry(retry + 1); engine.retry(); }}><RotateCw size={14}/></Button><Button aria-label={t('watch.remove')} onClick={remove}><Trash2 size={14}/></Button></div></header>
        <Select data-testid="card-profile" aria-label={t('navigation.strategies')} value={card.profile??'custom'} onChange={e=>changeProfile(e.target.value)} className="mt-2 text-xs"><option value="custom" disabled={!canUseCustom}>{t('sequence.otherStrategies')}</option><option value={H1_M5_PROFILE} disabled={!canUseH1}>{H1_M5_NAME}</option></Select>
        <p className={`my-3 text-[10px] ${unavailable ? 'text-warning' : 'text-muted'}`}>{t(`chart.status.${data.status}`)} · {card.timeframe} → {confirmation ?? '—'} · {confirmation && lowerData.closedCandles.length ? new Date((lowerData.closedCandles.at(-1)!.time + timeframeSeconds[confirmation]) * 1000).toLocaleTimeString() : '—'}</p>
        {notice && <p role="status" className="mb-2 flex items-center gap-2 text-xs"><Bell size={14}/>{t('watch.newSignal')}</p>}
        {unavailable && (data.error || lowerData.error ? <ChartErrorNotice error={data.error ?? lowerData.error}/> : <p className="text-xs text-warning">{t('monitor.unavailable')}</p>)}
        {card.provider === 'forex' && (data.error || lowerData.error) && <Button onClick={() => useAppStore.getState().setPage('settings')}>{t('chart.openSettings')}</Button>}
        {engine.running && <p role="status" className="text-xs text-muted">{t('analysis.loading')}</p>}
        <div className="signal-summaries">{rows.map(row => {
          const strategy = context.strategies.find(s => s.strategy.id === row.strategyId);
          const sequence = progress.find(p => p.strategyId === row.strategyId);
          const stage = unavailable || row.error ? 'paused' : sequence?.stage ?? 'waiting';
          return <div key={row.strategyId} className="signal-summary">
            <div className="min-w-0"><span className="block truncate text-xs font-semibold" title={strategy ? strategyText(strategy.strategy, language).name : row.analyzerId}>{signalModelLabel(row.strategyId,row.analyzerId)}{strategy && !strategy.strategy.isTemplate ? ` · ${strategyText(strategy.strategy, language).name}` : ''}</span>{['ict','smc'].includes(row.analyzerId)&&<span data-testid="source-bias" className="mr-2 text-[10px] text-muted" title={t('sequence.bias')}>{card.timeframe} {unavailable||row.error?'—':row.currentAnalysis?.direction==='bullish'?'↑':row.currentAnalysis?.direction==='bearish'?'↓':'—'}</span>}<span data-entry-stage={stage} className="text-[10px] text-muted">{confirmation ? t(`sequence.${stage}`) : t('sequence.noLower')}</span></div>
            <div className="text-right text-[10px]">{['zone', 'sweep', 'entry'].includes(stage) && sequence?.zone?.direction.toUpperCase()}<br/>{stage === 'entry' ? <>@ {sequence?.entry}<br/>R:R 1:2</> : ['zone', 'sweep'].includes(stage) ? `${stage === 'zone' ? 1 : 2}/3` : '—'}</div>
          </div>;
        })}</div>
        {!engine.running && !rows.length && <p className="text-xs text-muted">{t('analysis.waiting')}</p>}
        <Button className="mt-auto w-full" aria-expanded={false} onClick={flip}>{t('watch.back')}</Button>
      </div>
      <div className="signal-face signal-reverse" inert={!back} aria-hidden={!back}>
        <header className="mb-3 flex justify-between gap-3"><strong>{card.symbol} · {card.timeframe}</strong><Button onClick={flip}>{t('watch.front')}</Button></header>
        <div className="signal-detail-scroll">
          {confirmation && card.profile!==H1_M5_PROFILE && <label className="mb-3 block text-xs">{t('sequence.timeframe')}<Select aria-label={t('sequence.timeframe')} value={confirmation} onChange={e => changeConfirmation(e.target.value as ChartTimeframe)}>{chartTimeframes.filter(tf => timeframeSeconds[tf] < timeframeSeconds[card.timeframe]).map(tf => <option key={tf}>{tf}</option>)}</Select></label>}
          <ChartErrorNotice error={data.error ?? lowerData.error}/>{engine.error && <p role="alert">{t('analysis.workerError')}</p>}
          <details className="mb-3 text-[10px] text-muted"><summary>{t('monitor.help')}</summary><p>{t('sequence.help')}</p></details>
          {rows.map(row => { const strategy = context.strategies.find(s => s.strategy.id === row.strategyId), s = row.selectedSignal;
            const sequence = progress.find(p => p.strategyId === row.strategyId);
            return <div key={row.strategyId} className="mb-4 space-y-2 rounded-xl border border-line p-3">
              <h4 className="text-sm font-semibold">{strategy ? strategyText(strategy.strategy, language).name : row.analyzerId}</h4>
              <p className="text-xs font-semibold">{t(`sequence.${unavailable || row.error ? 'paused' : sequence?.stage ?? 'waiting'}`)}</p>
              {sequence?.zone && <div className="font-mono text-xs leading-6">
                <p>{sequence.zone.direction.toUpperCase()} · {sequence.zone.low}–{sequence.zone.high}</p>
                <p>1. {t('sequence.zone')} {sequence.touchedAt !== undefined && new Date((sequence.touchedAt + timeframeSeconds[confirmation!]) * 1000).toLocaleTimeString()}</p>
                <p>2. {t('sequence.sweep')} {sequence.sweptAt !== undefined ? `${new Date((sequence.sweptAt + timeframeSeconds[confirmation!]) * 1000).toLocaleTimeString()} · ${sequence.liquidity}` : '—'}</p>
                <p>3. {t('sequence.entry')} {sequence.completedAt !== undefined ? new Date((sequence.completedAt + timeframeSeconds[confirmation!]) * 1000).toLocaleTimeString() : '—'}</p>
                {sequence.structure !== undefined && <p>{t('sequence.structure')}: {sequence.structure} · {sequence.structureKind?.toUpperCase()}</p>}
                {sequence.entry !== undefined && <><PriceLevels provider={card.provider} symbol={card.symbol} direction={sequence.zone.direction} completedAt={sequence.completedAt} strategyId={sequence.strategyId} reference entry={sequence.entry} stopLoss={sequence.stopLoss} takeProfit={sequence.takeProfit}/><p>R:R 1:2</p></>}
              </div>}
              <p className="text-[10px] text-muted">{t('sequence.statistics')}</p>
              <details><summary className="text-xs">{t('sequence.rawAnalysis')}</summary>
              <p className={`text-[10px] ${signalQuality(row).alert ? 'text-foreground' : 'text-warning'}`}>{t(signalQuality(row).alert ? 'monitor.qualifiedExplanation' : 'monitor.filteredExplanation')}</p>
              <p className="text-xs">{s ? `${s.direction.toUpperCase()} · ${t(`analysis.patterns.${s.kind}`, { defaultValue: s.kind })}` : t('analysis.noSignal')}</p>
              {s && <><PriceLevels provider={card.provider} symbol={card.symbol} direction={s.direction} entry={s.entry} stopLoss={s.stopLoss} takeProfit={s.takeProfit}/><p className="text-xs">R:R {rr(row)}</p></>}
              <div className="grid grid-cols-2 gap-2 text-xs"><div>↑ {t('analysis.up')}<br/><AnalysisPercentage value={signalQuality(row).alert ? row.estimate?.up ?? null : null} sampleSize={row.estimate?.sampleSize ?? 0} confidence={row.estimate?.confidence ?? 'low'}/></div><div>↓ {t('analysis.down')}<br/><AnalysisPercentage value={signalQuality(row).alert ? row.estimate?.down ?? null : null} sampleSize={row.estimate?.sampleSize ?? 0} confidence={row.estimate?.confidence ?? 'low'}/></div></div>
              <p className="text-xs">{t('analysis.avgR')}: {row.stats?.avgR?.toFixed(2) ?? '—'} R · {t('analysis.sameSetupWinRate')}</p>
              <AnalysisPercentage value={row.stats?.winRate ?? null} sampleSize={row.stats?.sampleSize ?? 0} confidence={row.stats?.confidence ?? 'low'}/>

              </details>
              {back && row.currentAnalysis && data.closedCandles.at(-1) && <StrategyContext overlays={row.currentAnalysis.overlays} closePrice={data.closedCandles.at(-1)!.close}/>}
            </div>;
          })}
        </div>
      </div>
    </div>
  </article>;
}

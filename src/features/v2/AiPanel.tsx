import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type PointerEvent as ReactPointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ChartCandlestick, Mic, Newspaper, Send, Settings2, Square, Sunrise, Trash2, X } from 'lucide-react';
import { chartTimeframes, type AiAction, type AiError, type AiKind, type AiTurn, type ChartTarget, type ChartTimeframe } from '../../../shared/aiAgent';
import { type HearLanguage, type VoiceError, type VoiceStatus } from '../../../shared/voice';
import { useAppStore } from '../../store/app';
import { todayIso } from './common';
import { buildAiContext } from './aiContext';
import { VoiceOrb, type OrbMode } from './VoiceOrb';
import { SkillsTab } from './SkillsTab';
import { VoiceOverlay } from './VoiceOverlay';
import { findYoutube } from '../../../shared/skills';
import { currentStrategy } from './strategyChoice';
import { marksToDrawings } from '../mt5chart/claudeMarks';
import { replaceClaudeDrawings } from '../mt5chart/store';
import { openChartTab } from '../mt5chart/tabs';

type Msg = { id: string; role: 'user' | 'assistant'; text: string; actions?: AiAction[]; done?: Record<number, 'done' | 'dismissed' | 'failed'> };
const store = {
  get<T>(key: string, fallback: T): T { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v) as T; } catch { return fallback; } },
  set(key: string, value: unknown) { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Per-viewer convenience only. */ } },
};
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const MAX_RECORD_MS = 60_000;
let launchBriefingStarted = false;

async function runAction(action: AiAction): Promise<boolean> {
  if (action.type === 'analyze_chart') return true;
  if (action.type === 'navigate') { useAppStore.getState().setPage(action.page); return true; }
  if (action.type === 'add_mistake') {
    const r = await window.desktop.invoke('workspace:mistake-save', { text: action.text });
    if (r.ok) window.dispatchEvent(new Event('tumar:mistakes-changed'));
    return r.ok;
  }
  if (action.type === 'strategy') return (await window.desktop.invoke('workspace:card-save', { title: action.title, body: action.body, video: null })).ok;
  const notes = await window.desktop.invoke('workspace:notes', { month: action.date.slice(0, 7) });
  const existing = notes.ok ? notes.value.find(n => n.date === action.date)?.text : undefined;
  const text = existing ? `${existing}\n${action.text}` : action.text;
  return (await window.desktop.invoke('workspace:note-save', { date: action.date, text: text.slice(0, 20000) })).ok;
}

function levelOf(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer>) {
  analyser.getByteTimeDomainData(buffer);
  let sum = 0; for (const v of buffer) { const d = (v - 128) / 128; sum += d * d; }
  return Math.min(1, Math.sqrt(sum / buffer.length) * 4.5);
}

/** Floating Claude assistant: chat, dictation by push-to-talk, morning briefing, news and confirmed in-app actions. */
export function AiPanel() {
  const { t, i18n } = useTranslation();
  const language = (['kk', 'ru', 'en'].includes(i18n.language) ? i18n.language : 'ru') as 'kk' | 'ru' | 'en';
  const settingsReady = useAppStore(s => s.loadStatus === 'ready');
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<AiError | null>(null);
  const [messages, setMessages] = useState<Msg[]>(() => store.get<Msg[]>('tumar.messages', []));
  const [input, setInput] = useState(''), [unread, setUnread] = useState(false);
  const openRef = useRef(open); openRef.current = open;
  // Speech is recognised in whatever language the user talks; briefings, news and analysis use the interface language.
  const hearLang: HearLanguage = 'auto';
  const [onLaunch, setOnLaunch] = useState<boolean>(() => store.get('claude.launchBriefing', true));
  const [mode, setMode] = useState<OrbMode>('idle');
  const [tab, setTab] = useState<'chat' | 'learn'>('chat');
  const [panelPos, setPanelPos] = useState<{ x: number; y: number } | null>(() => store.get<{ x: number; y: number } | null>('claude.panelPos', null));
  const panelRef = useRef<HTMLElement>(null);
  const drag = useRef<{ dx: number; dy: number; w: number; h: number } | null>(null);
  const [voiceShow, setVoiceShow] = useState(false);
  const fabMovedRef = useRef(false);
  const [fabPos, setFabPos] = useState<{ x: number; y: number } | null>(() => store.get<{ x: number; y: number } | null>('claude.fabPos', null));
  const fabDrag = useRef<{ sx: number; sy: number; dx: number; dy: number; moved: boolean } | null>(null);
  const [chartOpen, setChartOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [chart, setChart] = useState<ChartTarget>(() => store.get<ChartTarget>('claude.chart', { symbol: 'XAUUSD', timeframe: 'H1' }));
  const [hearing, setHearing] = useState(false), [voiceError, setVoiceError] = useState<VoiceError | 'MIC_DENIED' | null>(null);
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus | null>(null), [showSetup, setShowSetup] = useState(false);
  const list = useRef<HTMLDivElement>(null), busyRef = useRef(false);
  const level = useRef<() => number>(() => 0);
  const audioCtx = useRef<AudioContext | null>(null);
  const recorder = useRef<{ rec: MediaRecorder; stream: MediaStream; chunks: Blob[]; timer: number; started: number } | null>(null);
  const holdStart = useRef(0), toggled = useRef(false), pendingStop = useRef(false);

  useEffect(() => { store.set('tumar.messages', messages.slice(-40)); list.current?.scrollTo({ top: list.current.scrollHeight }); }, [messages]);
  useEffect(() => { if (open) setUnread(false); }, [open]);
  useEffect(() => store.set('claude.launchBriefing', onLaunch), [onLaunch]);
  useEffect(() => store.set('claude.chart', chart), [chart]);
  useEffect(() => store.set('claude.panelPos', panelPos), [panelPos]);
  useEffect(() => store.set('claude.fabPos', fabPos), [fabPos]);
  useEffect(() => { setVoiceShow(mode === 'listening'); }, [mode]);
  // Keep a moved panel inside the window when the window shrinks.
  useEffect(() => {
    const clamp = (p: { x: number; y: number } | null, w: number, h: number) => p && ({ x: Math.max(8, Math.min(p.x, window.innerWidth - w - 8)), y: Math.max(8, Math.min(p.y, window.innerHeight - h - 8)) });
    const fit = () => { setPanelPos(p => clamp(p, 360, 380)); setFabPos(p => clamp(p, 64, 64)); };
    fit();
    window.addEventListener('resize', fit); return () => window.removeEventListener('resize', fit);
  }, []);
  useEffect(() => { if (!busy && !recorder.current) setMode('idle'); else if (busy) setMode('thinking'); }, [busy]);

  const refreshVoice = useCallback(async () => {
    const r = await window.desktop.invoke('voice:status', undefined);
    if (r.ok) setVoiceStatus(r.value);
    return r.ok ? r.value : null;
  }, []);
  useEffect(() => { if (open) void refreshVoice(); }, [open, refreshVoice]);
  useEffect(() => {
    if (!voiceStatus || voiceStatus.phase === 'idle') return;
    const timer = window.setInterval(() => void refreshVoice(), 2000);
    return () => window.clearInterval(timer);
  }, [voiceStatus, refreshVoice]);

  const ctx = () => { audioCtx.current ??= new AudioContext(); void audioCtx.current.resume(); return audioCtx.current; };

  const askRef = useRef<(kind: AiKind, text: string, spoken?: boolean, target?: ChartTarget, echo?: boolean, heard?: string) => Promise<string | null>>(async () => null);
  const ask = useCallback(async (kind: AiKind, text: string, spoken = false, target?: ChartTarget, echo = true, _heard?: string) => {
    if (busyRef.current) return null;
    busyRef.current = true; setBusy(true); setError(null);
    // A chart is analysed only by a strategy the user taught: without one, open the teaching tab.
    const strategy = kind === 'chart' ? await currentStrategy().catch(() => null) : null;
    if (kind === 'chart' && !strategy) { busyRef.current = false; setBusy(false); setError('NO_STRATEGY'); setTab('learn'); return null; }
    const history: AiTurn[] = messages.slice(-12).map(m => ({ role: m.role, text: m.text.slice(0, 4000) }));
    const mine = uid();
    if (kind === 'chat' || (kind === 'chart' && echo)) setMessages(m => [...m, { id: mine, role: 'user', text: kind === 'chart' && target ? `${text} · ${target.symbol} ${target.timeframe} · ${strategy?.title ?? ''}` : text }]);
    try {
      const context = await buildAiContext(todayIso());
      const r = await window.desktop.invoke('ai:ask', { kind, text, language, history, context, today: todayIso(), ...(spoken ? { voice: true } : {}), ...(target ? { chart: target } : {}), ...(strategy ? { strategyId: strategy.id } : {}) });
      if (!r.ok) { setError(r.error); return null; }
      // Chart reading is read-only, so it runs straight away instead of waiting for a confirmation.
      const chartIndex = r.value.actions.findIndex(a => a.type === 'analyze_chart');
      const chartAction = chartIndex >= 0 ? r.value.actions[chartIndex] as Extract<AiAction, { type: 'analyze_chart' }> : null;
      const heard = spoken && kind === 'chat' ? r.value.heard : undefined; // Show the words that were meant, not the misheard letters.
      setMessages(m => [...m.map(x => (heard && x.id === mine ? { ...x, text: heard } : x)), { id: uid(), role: 'assistant', text: r.value.reply, actions: r.value.actions, done: chartIndex >= 0 ? { [chartIndex]: 'done' } : {} }]);
      if (kind === 'chart' && target && r.value.marks?.length) {
        await replaceClaudeDrawings(target.symbol, marksToDrawings(r.value.marks));
        openChartTab(target.symbol, target.timeframe); useAppStore.getState().setPage('chart');
      }
      busyRef.current = false; setBusy(false);
      if (!openRef.current) setUnread(true);
      if (chartAction) window.setTimeout(() => void askRef.current('chart', heard ?? text, spoken, { symbol: chartAction.symbol, timeframe: chartAction.timeframe }, false), 0);
      return r.value.reply;
    } catch { setError('FAILED'); return null; }
    finally { busyRef.current = false; setBusy(false); }
  }, [messages, language]);
  askRef.current = ask;
  // The chart page asks Claude to analyse the visible symbol and timeframe.
  useEffect(() => {
    const run = (event: Event) => {
      const detail = (event as CustomEvent<ChartTarget>).detail;
      if (!detail || !/^[A-Z0-9][A-Z0-9._#-]{1,19}$/.test(detail.symbol) || !chartTimeframes.includes(detail.timeframe)) return;
      setOpen(true); setTab('chat');
      void askRef.current('chart', t('v2.ai.chart.request'), false, detail);
    };
    const teach = () => { setOpen(true); setTab('learn'); }, show = () => setOpen(v => !v);
    window.addEventListener('claude:analyze-chart', run); window.addEventListener('claude:teach', teach); window.addEventListener('claude:toggle', show);
    return () => { window.removeEventListener('claude:analyze-chart', run); window.removeEventListener('claude:teach', teach); window.removeEventListener('claude:toggle', show); };
  }, [t]);

  // While a video is being studied, wait for the result and show the strategy, whatever page or tab is open.
  useEffect(() => {
    let timer = 0;
    const check = async () => {
      const r = await window.desktop.invoke('skills:status', undefined).catch(() => null);
      if (!r?.ok || r.value.stage !== 'idle') return;
      window.clearInterval(timer); timer = 0;
      const { draft } = r.value; if (!draft) return;
      setOpen(true); setTab('learn');
      setMessages(m => [...m, { id: uid(), role: 'assistant', text: `${draft.title}\n${draft.summary}` }]);
    };
    const start = () => { if (!timer) timer = window.setInterval(() => void check(), 2000); };
    window.addEventListener('claude:learning', start);
    return () => { window.clearInterval(timer); window.removeEventListener('claude:learning', start); };
  }, []);

  // Every launch: the day plan and the news are prepared quietly; a dot on Claude shows they are ready (once per app start).
  useEffect(() => {
    // Wait for the saved settings: before that the interface language is still the default one.
    if (!settingsReady || !store.get('claude.launchBriefing', true) || launchBriefingStarted) return;
    launchBriefingStarted = true;
    const timer = window.setTimeout(() => void askRef.current('daily', i18n.t('v2.ai.dailyRequest')), 1500);
    return () => window.clearTimeout(timer);
  }, [settingsReady, i18n]);

  async function startRecording() {
    if (recorder.current || busyRef.current || hearing) return;
    setVoiceError(null); pendingStop.current = false;
    const status = voiceStatus?.ready ? voiceStatus : await refreshVoice();
    if (!status?.ready) { setShowSetup(true); return; }
    if (!(await window.desktop.invoke('voice:microphone', undefined))) { setVoiceError('MIC_DENIED'); return; }
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { setVoiceError('MIC_DENIED'); return; }
    const rec = new MediaRecorder(stream, { mimeType: 'audio/webm;codecs=opus' });
    const chunks: Blob[] = [];
    rec.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    try {
      const c = ctx(), analyser = c.createAnalyser(); analyser.fftSize = 512;
      c.createMediaStreamSource(stream).connect(analyser);
      const buf = new Uint8Array(analyser.fftSize); level.current = () => levelOf(analyser, buf);
    } catch { level.current = () => 0.4; }
    rec.start(250);
    recorder.current = { rec, stream, chunks, started: Date.now(), timer: window.setTimeout(() => void stopRecording(), MAX_RECORD_MS) };
    setMode('listening');
    if (pendingStop.current) void stopRecording(); // The key was released while the mic was starting.
  }

  async function stopRecording() {
    const current = recorder.current; if (!current) return;
    recorder.current = null; toggled.current = false;
    window.clearTimeout(current.timer);
    const stopped = new Promise<void>(resolve => { current.rec.onstop = () => resolve(); });
    current.rec.stop(); await stopped;
    current.stream.getTracks().forEach(track => track.stop());
    level.current = () => 0;
    if (Date.now() - current.started < 500) { setMode('idle'); return; }
    setHearing(true); setMode('thinking');
    try {
      const audio = new Uint8Array(await new Blob(current.chunks, { type: 'audio/webm' }).arrayBuffer());
      const r = await window.desktop.invoke('voice:hear', { audio, mimeType: 'audio/webm', language: hearLang });
      if (!r.ok) { setVoiceError(r.error); setMode('idle'); return; }
      const text = r.value.text.trim();
      if (!text) { setMode('idle'); return; }
      setHearing(false);
      await ask('chat', text.slice(0, 4000), true, undefined, true, r.value.language);
    } catch { setVoiceError('FAILED'); setMode('idle'); }
    finally { setHearing(false); }
  }

  // Hold to talk; a quick tap toggles recording on, the next tap sends it.
  function micDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) return;
    if (recorder.current && toggled.current) { void stopRecording(); return; }
    event.currentTarget.setPointerCapture(event.pointerId);
    holdStart.current = Date.now(); void startRecording();
  }
  function micUp() {
    if (!holdStart.current) return;
    const held = Date.now() - holdStart.current; holdStart.current = 0;
    if (held < 350) toggled.current = true; else if (recorder.current) void stopRecording(); else pendingStop.current = true;
  }

  // Keyboard push-to-talk: hold the ` (Ё) key in TraderApp; Ctrl+Shift+Space works from any window (press, talk, press again).
  const keys = useRef({ start: startRecording, stop: stopRecording });
  keys.current = { start: startRecording, stop: stopRecording };
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== 'Backquote' || e.ctrlKey || e.altKey || e.metaKey) return;
      e.preventDefault(); if (e.repeat || recorder.current) return;
      setOpen(true); toggled.current = false; void keys.current.start();
    };
    const up = (e: KeyboardEvent) => { if (e.code !== 'Backquote') return; e.preventDefault(); if (toggled.current) return; if (recorder.current) void keys.current.stop(); else pendingStop.current = true; };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    const off = window.desktop.onVoiceHotkey?.(() => {
      if (recorder.current) { void keys.current.stop(); return; }
      setOpen(true); toggled.current = true; void keys.current.start();
    });
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); off?.(); };
  }, []);

  async function setupVoice() {
    setVoiceError(null);
    const r = await window.desktop.invoke('voice:setup', undefined);
    if (r.ok) setVoiceStatus(r.value); else setVoiceError(r.error);
  }

  const [cleared, setCleared] = useState<Msg[] | null>(null);
  useEffect(() => { if (!cleared) return; const timer = window.setTimeout(() => setCleared(null), 8000); return () => window.clearTimeout(timer); }, [cleared]);
  function clearChat() { setCleared(messages); setMessages([]); setError(null); setVoiceError(null); }
  async function watchVideo(url: string) {
    setError(null); setTab('learn');
    const r = await window.desktop.invoke('skills:learn', { source: 'youtube', url, language });
    if (!r.ok) { setTab('chat'); setMessages(m => [...m, { id: uid(), role: 'user', text: url }, { id: uid(), role: 'assistant', text: t(`v2.ai.skills.errors.${r.error}`) }]); return; }
    window.dispatchEvent(new Event('claude:learning'));
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const text = input.trim(); if (!text || busy) return;
    const link = findYoutube(text);
    // A YouTube link in the chat means "watch it and tell me the strategy".
    if (link) { setInput(''); void watchVideo(link); return; }
    setInput(''); void ask('chat', text);
  }
  async function decide(msg: Msg, index: number, accept: boolean) {
    const action = msg.actions?.[index]; if (!action) return;
    const state = accept ? (await runAction(action).catch(() => false) ? 'done' : 'failed') : 'dismissed';
    setMessages(items => items.map(m => (m.id === msg.id ? { ...m, done: { ...m.done, [index]: state } } : m)));
  }
  const describe = (a: AiAction) => a.type === 'analyze_chart' ? `${a.symbol} ${a.timeframe}` : a.type === 'navigate' ? t(`navigation.${a.page}`) : a.type === 'strategy' ? a.title : a.type === 'day_plan' ? `${a.date}: ${a.text}` : a.text;
  function dragStart(event: ReactPointerEvent<HTMLElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    const rect = panelRef.current?.getBoundingClientRect(); if (!rect) return;
    drag.current = { dx: event.clientX - rect.left, dy: event.clientY - rect.top, w: rect.width, h: rect.height };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function dragMove(event: ReactPointerEvent<HTMLElement>) {
    const d = drag.current, el = panelRef.current; if (!d || !el) return;
    const x = Math.max(8, Math.min(event.clientX - d.dx, window.innerWidth - d.w - 8));
    const y = Math.max(8, Math.min(event.clientY - d.dy, window.innerHeight - d.h - 8));
    // Move the element directly while dragging; React state is updated once on release.
    Object.assign(el.style, { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto' });
  }
  function dragEnd() {
    const el = panelRef.current; if (!drag.current || !el) return;
    drag.current = null;
    const rect = el.getBoundingClientRect();
    setPanelPos({ x: Math.round(rect.left), y: Math.round(rect.top) });
  }
  const panelStyle: CSSProperties | undefined = panelPos ? { left: panelPos.x, top: panelPos.y, right: 'auto', bottom: 'auto' } : undefined;
  const recording = mode === 'listening';
  const subtitle = recording ? t('v2.ai.mic.listening') : hearing ? t('v2.ai.mic.hearing') : busy ? t('v2.ai.thinking') : t('v2.ai.tagline');
  const installing = voiceStatus?.phase && voiceStatus.phase !== 'idle';

  return <>
    {!open && <button type="button" className="tumar-fab" style={fabPos ? { left: fabPos.x, top: fabPos.y, right: 'auto', bottom: 'auto' } : undefined}
      onPointerDown={e => { if (e.button !== 0) return; const r = e.currentTarget.getBoundingClientRect(); fabDrag.current = { sx: e.clientX, sy: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => { const d = fabDrag.current; if (!d) return; if (!d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return; d.moved = true;
        const el = e.currentTarget; Object.assign(el.style, { left: `${Math.max(8, Math.min(e.clientX - d.dx, window.innerWidth - el.offsetWidth - 8))}px`, top: `${Math.max(8, Math.min(e.clientY - d.dy, window.innerHeight - el.offsetHeight - 8))}px`, right: 'auto', bottom: 'auto' }); }}
      onPointerUp={e => { const d = fabDrag.current; fabDrag.current = null; if (d?.moved) { fabMovedRef.current = true; const r = e.currentTarget.getBoundingClientRect(); setFabPos({ x: Math.round(r.left), y: Math.round(r.top) }); } }}
      onClick={() => { if (fabDrag.current === null && !fabMovedRef.current) setOpen(true); fabMovedRef.current = false; }} aria-label={t('v2.ai.open')} title={t('v2.ai.name')} data-unread={unread || undefined}><VoiceOrb size={46} mode={mode} level={level} /></button>}
    <VoiceOverlay active={voiceShow} mode="listening" level={level} label={t('v2.ai.mic.listening')} />
    {open && <aside ref={panelRef} className="tumar-panel" data-floating={panelPos ? true : undefined} style={panelStyle} aria-label={t('v2.ai.name')}>
      <header onPointerDown={dragStart} onPointerMove={dragMove} onPointerUp={dragEnd} onPointerCancel={dragEnd} onDoubleClick={() => { setPanelPos(null); if (panelRef.current) panelRef.current.removeAttribute('style'); }} title={t('v2.ai.dragHint')}>
        <VoiceOrb size={28} mode={mode} level={level} />
        <div className="tumar-title"><strong>{t('v2.ai.name')}</strong>{subtitle !== t('v2.ai.tagline') && <span aria-live="polite">{subtitle}</span>}</div>
        <div className="claude-seg" role="tablist">
          {(['chat', 'learn'] as const).map(id => <button key={id} type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>{t(`v2.ai.tabs.${id}`)}</button>)}
        </div>
        {messages.length > 0 && tab === 'chat' && <button type="button" disabled={busy} onClick={clearChat} aria-label={t('v2.ai.clear')} title={t('v2.ai.clear')}><Trash2 size={15} /></button>}
        <button type="button" onClick={() => setSettingsOpen(v => !v)} aria-expanded={settingsOpen} aria-label={t('v2.ai.settings')} title={t('v2.ai.settings')}><Settings2 size={15} /></button>
        <button type="button" onClick={() => setOpen(false)} aria-label={t('v2.common.close')}><X size={15} /></button>
      </header>
      {settingsOpen && <div className="claude-settings">
        <label className="claude-check"><input type="checkbox" checked={onLaunch} onChange={e => setOnLaunch(e.target.checked)} />{t('v2.ai.onLaunch')}</label>
      </div>}
      {tab === 'learn' ? <div className="tumar-list"><SkillsTab language={language} /></div> : <>
      <div className="claude-tools">
        <button type="button" disabled={busy} onClick={() => setChartOpen(v => !v)} aria-expanded={chartOpen} title={t('v2.ai.chart.button')}><ChartCandlestick size={13} />{t('v2.ai.chart.button')}</button>
        <button type="button" disabled={busy} onClick={() => void ask('daily', t('v2.ai.dailyRequest'))} title={t('v2.ai.briefing')}><Sunrise size={13} />{t('v2.ai.briefingShort')}</button>
        <button type="button" disabled={busy} onClick={() => void ask('news', t('v2.ai.newsRequest'))} title={t('v2.ai.news')}><Newspaper size={13} />{t('v2.ai.news')}</button>
      </div>
      {chartOpen && <form className="tumar-quick claude-chart-row" onSubmit={e => { e.preventDefault(); const symbol = chart.symbol.trim().toUpperCase(); if (!/^[A-Z0-9][A-Z0-9._#-]{1,19}$/.test(symbol)) return; setChartOpen(false); void ask('chart', t('v2.ai.chart.request'), false, { symbol, timeframe: chart.timeframe }); }}>
        <input value={chart.symbol} maxLength={20} aria-label={t('v2.ai.chart.symbol')} onChange={e => setChart(c => ({ ...c, symbol: e.target.value }))} />
        <select value={chart.timeframe} aria-label="TF" onChange={e => setChart(c => ({ ...c, timeframe: e.target.value as ChartTimeframe }))}>{chartTimeframes.map(tf => <option key={tf} value={tf}>{tf}</option>)}</select>
        <button type="submit" disabled={busy}>{t('v2.ai.chart.run')}</button>
      </form>}
      <div className="tumar-list" ref={list}>
        {cleared && !messages.length && <button type="button" className="claude-undo" onClick={() => { setMessages(cleared); setCleared(null); }}>{t('v2.ai.undoClear')}</button>}
        {!messages.length && <p className="tumar-hello">{t('v2.ai.hello')}</p>}
        {messages.map(m => <div key={m.id} className="tumar-msg" data-role={m.role}>
          <p>{m.text}</p>
          {m.actions?.map((a, i) => <div key={i} className="tumar-action">
            <span className="tumar-action-kind">{t(`v2.ai.action.${a.type}`)}</span><span className="tumar-action-text">{describe(a)}</span>
            {m.done?.[i] ? <em>{t(`v2.ai.state.${m.done[i]}`)}</em> : <div className="tumar-action-buttons">
              <button type="button" onClick={() => void decide(m, i, true)}>{t('v2.ai.confirm')}</button>
              <button type="button" className="is-ghost" onClick={() => void decide(m, i, false)}>{t('v2.ai.dismiss')}</button></div>}
          </div>)}
        </div>)}
        {(busy || hearing) && <div className="tumar-msg" data-role="assistant"><p className="tumar-dots"><span /><span /><span /></p></div>}
        {(showSetup || installing) && !voiceStatus?.ready && <div className="claude-setup">
          <strong>{t('v2.ai.mic.setupTitle')}</strong>
          <p>{installing ? t(`v2.ai.mic.${voiceStatus!.phase}`) : t('v2.ai.mic.setupBody')}</p>
          {!installing && <div className="tumar-action-buttons">
            <button type="button" onClick={() => void setupVoice()}>{t('v2.ai.mic.setupButton')}</button>
            <button type="button" className="is-ghost" onClick={() => setShowSetup(false)}>{t('v2.ai.dismiss')}</button></div>}
          {installing && <span className="claude-setup-bar" />}
        </div>}
      </div>
      </>}
      {error && <p className="tumar-error" role="alert">{t(`v2.ai.errors.${error}`)}</p>}
      {(voiceError || voiceStatus?.error) && <p className="tumar-error" role="alert">{t(`v2.ai.mic.errors.${voiceError ?? voiceStatus?.error}`, { defaultValue: t('v2.ai.mic.errors.FAILED') })}</p>}
      <form className="tumar-input" onSubmit={submit}>
        <textarea rows={2} value={input} maxLength={4000} placeholder={recording ? t('v2.ai.mic.listening') : t('v2.ai.placeholder')} onChange={e => setInput(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(e as unknown as FormEvent); } }} />
        <button type="button" className="claude-mic" data-recording={recording || undefined} disabled={(busy || hearing) && !recording}
          onPointerDown={micDown} onPointerUp={micUp} onPointerCancel={micUp}
          onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && !e.repeat) { e.preventDefault(); if (recorder.current) void stopRecording(); else { toggled.current = true; void startRecording(); } } }}
          aria-label={recording ? t('v2.ai.mic.stop') : t('v2.ai.mic.hold')} title={t('v2.ai.mic.hold')}>
          {recording ? <Square size={14} fill="currentColor" /> : <Mic size={17} />}
        </button>
        <button type="submit" disabled={busy || !input.trim()} aria-label={t('v2.ai.send')}><Send size={16} /></button>
      </form>
    </aside>}
  </>;
}

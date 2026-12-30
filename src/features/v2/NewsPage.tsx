import { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import { CALENDAR_PARTITION, calendarCurrencies, calendarUrl, newsTopics, type CalendarCurrency, type CalendarView, type NewsItem, type NewsTopic } from '../../../shared/marketNews';
import { useAppStore } from '../../store/app';

const texts = {
  kk: { calendar: 'Экономикалық күнтізбе', today: 'Бүгін', week: 'Апта', impact: 'Маңыздылық', all: 'Бәрі', mid: 'Орташа және жоғары', high: 'Тек маңызды', currencies: 'Валюталар', reload: 'Жаңарту', loading: 'Күнтізбе жүктеліп жатыр…', slow: 'Күнтізбе ашылмай жатыр. Интернетті тексеріп, «Жаңарту» бас.', by: 'Нақты уақыттағы экономикалық күнтізбені ұсынған:', zone: 'Уақыт: GMT+5', news: 'Нарық жаңалықтары', topics: { forex: 'Форекс', commodities: 'Алтын, мұнай', indicators: 'Көрсеткіштер', economy: 'Экономика' }, wait: 'Жаңалықтар жүктеліп жатыр…', fail: 'Жаңалықтар жүктелмеді. Интернетті тексеріп, қайта бас.', fallback: 'Investing.com жауап бермеді, жаңалықтар FXStreet-тен (ағылшынша).', now: 'жаңа ғана', min: 'мин бұрын', hour: 'сағ бұрын' },
  ru: { calendar: 'Экономический календарь', today: 'Сегодня', week: 'Неделя', impact: 'Важность', all: 'Все', mid: 'Средние и важные', high: 'Только важные', currencies: 'Валюты', reload: 'Обновить', loading: 'Календарь загружается…', slow: 'Календарь не открывается. Проверь интернет и нажми «Обновить».', by: 'Экономический календарь в реальном времени предоставлен:', zone: 'Время: GMT+5', news: 'Новости рынка', topics: { forex: 'Форекс', commodities: 'Золото, нефть', indicators: 'Показатели', economy: 'Экономика' }, wait: 'Новости загружаются…', fail: 'Новости не загрузились. Проверь интернет и нажми ещё раз.', fallback: 'Investing.com не ответил, новости с FXStreet (на английском).', now: 'только что', min: 'мин назад', hour: 'ч назад' },
  en: { calendar: 'Economic calendar', today: 'Today', week: 'Week', impact: 'Importance', all: 'All', mid: 'Medium and high', high: 'High only', currencies: 'Currencies', reload: 'Refresh', loading: 'Loading the calendar…', slow: 'The calendar is not opening. Check the internet and press Refresh.', by: 'Real-time economic calendar provided by', zone: 'Time: GMT+5', news: 'Market news', topics: { forex: 'Forex', commodities: 'Gold, oil', indicators: 'Indicators', economy: 'Economy' }, wait: 'Loading news…', fail: 'News did not load. Check the internet and try again.', fallback: 'Investing.com did not answer; news is from FXStreet.', now: 'just now', min: 'min ago', hour: 'h ago' },
} as const;
const KEY = 'news.calendar', currencies = Object.keys(calendarCurrencies) as CalendarCurrency[];
function loadView(): CalendarView {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '') as Partial<CalendarView>;
    return { period: v.period === 'week' ? 'week' : 'day', importance: v.importance === 1 || v.importance === 3 ? v.importance : 2, currencies: Array.isArray(v.currencies) ? currencies.filter(c => v.currencies!.includes(c)) : [] };
  } catch { return { period: 'day', importance: 2, currencies: [] }; }
}

export function NewsPage() {
  const language = useAppStore(s => s.settings?.language ?? 'ru'), text = texts[language];
  const [view, setView] = useState(loadView), [round, setRound] = useState(0), [frame, setFrame] = useState<'loading' | 'slow' | 'ready'>('loading');
  const src = calendarUrl(view, language);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(view)); } catch { /* kept for this session */ } }, [view]);
  const holder = useRef<HTMLDivElement>(null);
  // Investing.com refuses to sit inside a local file's iframe, so its widget gets its own sandboxed view.
  useEffect(() => {
    const box = holder.current; if (!box) return;
    setFrame('loading');
    const guest = document.createElement('webview'); guest.setAttribute('partition', CALENDAR_PARTITION); guest.setAttribute('allowpopups', ''); guest.setAttribute('src', src); guest.setAttribute('title', text.calendar);
    let failed = false; const show = () => { guest.toggleAttribute('data-ready', true); setFrame('ready'); };
    guest.addEventListener('dom-ready', () => { if (!failed) show(); });
    guest.addEventListener('did-fail-load', event => { const e = event as Event & { errorCode?: number; isMainFrame?: boolean }; if (e.isMainFrame && e.errorCode !== -3) { failed = true; guest.removeAttribute('data-ready'); setFrame('slow'); } });
    box.append(guest); const timer = window.setTimeout(() => setFrame(f => (f === 'loading' ? 'slow' : f)), 20_000);
    return () => { window.clearTimeout(timer); guest.remove(); };
  }, [src, round, text.calendar]);
  const toggle = (c: CalendarCurrency) => setView(v => ({ ...v, currencies: v.currencies.includes(c) ? v.currencies.filter(x => x !== c) : currencies.filter(x => x === c || v.currencies.includes(x)) }));

  const [topic, setTopic] = useState<NewsTopic>('forex'), [items, setItems] = useState<NewsItem[] | null>(null), [state, setState] = useState<'loading' | 'ready' | 'fail'>('loading'), [fallback, setFallback] = useState(false), [ask, setAsk] = useState(0), [now, setNow] = useState(Date.now);
  useEffect(() => {
    let live = true; setState('loading');
    void window.desktop.invoke('market-news:list', { topic, language, ...(ask ? { fresh: true } : {}) }).then(r => {
      if (!live) return; if (r.ok) { setItems(r.value.items); setFallback(r.value.fallback); setNow(Date.now()); setState('ready'); } else { setItems(null); setState('fail'); }
    }).catch(() => { if (live) { setItems(null); setState('fail'); } });
    return () => { live = false; };
  }, [topic, language, ask]);
  // Headlines refresh by themselves while the page is open.
  useEffect(() => { const timer = window.setInterval(() => setAsk(n => n + 1), 5 * 60_000); return () => window.clearInterval(timer); }, []);
  const ago = useCallback((time: number | null) => {
    if (time === null) return ''; const minutes = Math.round((now / 1000 - time) / 60);
    if (minutes < 1) return text.now; if (minutes < 60) return `${minutes} ${text.min}`; if (minutes < 1440) return `${Math.floor(minutes / 60)} ${text.hour}`;
    const d = new Date(time * 1000), two = (n: number) => String(n).padStart(2, '0'); return `${two(d.getDate())}.${two(d.getMonth() + 1)} ${two(d.getHours())}:${two(d.getMinutes())}`;
  }, [now, text]);

  return <div className="news-page" data-testid="news-page">
    <section className="news-panel" aria-labelledby="news-calendar">
      <header><h2 id="news-calendar">{text.calendar}</h2><span>{text.zone}</span><button type="button" className="v4-icon-btn" aria-label={text.reload} title={text.reload} onClick={() => setRound(n => n + 1)}><RefreshCw size={14} /></button></header>
      <div className="news-filters">
        <div className="v4-seg" role="group">{(['day', 'week'] as const).map(p => <button key={p} type="button" aria-pressed={view.period === p} onClick={() => setView(v => ({ ...v, period: p }))}>{p === 'day' ? text.today : text.week}</button>)}</div>
        <div className="v4-seg" role="group" aria-label={text.impact}>{([1, 2, 3] as const).map(n => <button key={n} type="button" aria-pressed={view.importance === n} onClick={() => setView(v => ({ ...v, importance: n }))}>{n === 1 ? text.all : n === 2 ? text.mid : text.high}</button>)}</div>
        <div className="news-currencies" role="group" aria-label={text.currencies}>{currencies.map(c => <button key={c} type="button" aria-pressed={view.currencies.includes(c)} onClick={() => toggle(c)}>{c}</button>)}</div>
      </div>
      <div className="news-frame">
        {frame !== 'ready' && <p role="status">{frame === 'slow' ? text.slow : text.loading}</p>}
        <div ref={holder} />
      </div>
      <p className="news-by">{text.by} <a href={language === 'en' ? 'https://www.investing.com/' : 'https://ru.investing.com/'} target="_blank" rel="noreferrer">Investing.com</a></p>
    </section>
    <section className="news-panel" aria-labelledby="news-headlines">
      <header><h2 id="news-headlines">{text.news}</h2><button type="button" className="v4-icon-btn" data-busy={state === 'loading' || undefined} aria-label={text.reload} title={text.reload} onClick={() => setAsk(n => n + 1)}><RefreshCw size={14} /></button></header>
      <div className="news-filters"><div className="v4-seg" role="group">{newsTopics.map(n => <button key={n} type="button" aria-pressed={topic === n} onClick={() => { setItems(null); setTopic(n); }}>{text.topics[n]}</button>)}</div></div>
      {fallback && state === 'ready' && <p className="news-note">{text.fallback}</p>}
      {state === 'fail' ? <p className="news-note" role="alert">{text.fail}</p> : !items ? <p className="news-note" role="status">{text.wait}</p>
        : <ul className="news-list">{items.map(i => <li key={i.url}><a href={i.url} target="_blank" rel="noreferrer"><strong>{i.title}</strong><span>{ago(i.time)}{i.time !== null && ' · '}{i.source}<ExternalLink size={11} aria-hidden="true" /></span></a></li>)}</ul>}
    </section>
  </div>;
}

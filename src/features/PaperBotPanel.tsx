import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PaperState } from '../../shared/paperBot';
import { Button, Card } from '../components/ui';

const text = {
  kk: { title: 'Демо-бот', start: 'Бастау', pause: 'Кіруді тоқтату', balance: 'Баланс', position: 'Ашық позиция', journal: 'Журнал', error: 'Қосылу қатесі', lead: 'Виртуалды сауда. Нақты ақша қолданылмайды.', fine: 'Қолданба ашық кезде жұмыс істейді. SL/TP жабылған 1м свечамен модельденеді. Екі деңгей бір свечада болса, SL бірінші. Комиссия 0,05% әр жаққа, сырғу 0,02%, funding резерві 0,03% — болжам.', empty: 'Мәміле жоқ', running: 'Қосулы', stopped: 'Тоқтатылған', noPosition: 'Позиция жоқ' },
  ru: { title: 'Демо-бот', start: 'Запустить', pause: 'Пауза входов', balance: 'Баланс', position: 'Открытая позиция', journal: 'Журнал', error: 'Ошибка подключения', lead: 'Виртуальная торговля. Реальные средства не используются.', fine: 'Работает при открытом приложении. SL/TP моделируются по закрытым 1м свечам. При двух касаниях первым считается SL. Комиссия 0,05% за сторону, проскальзывание 0,02%, резерв funding 0,03% — оценки.', empty: 'Нет сделок', running: 'Включён', stopped: 'Остановлен', noPosition: 'Позиции нет' },
  en: { title: 'Demo bot', start: 'Start', pause: 'Pause entries', balance: 'Balance', position: 'Open position', journal: 'Journal', error: 'Connection error', lead: 'Paper trading. No real funds are used.', fine: 'Requires the app running. SL/TP simulated from closed 1m candles; SL first if both touched. Fee 0.05% per side, slippage 0.02%, funding reserve 0.03% are assumptions.', empty: 'No trades', running: 'Running', stopped: 'Stopped', noPosition: 'No position' },
};
const rules = ['Risk 0.5%', 'Day 2%', 'Max 3/day', '3×', 'Net R:R ≥ 2'];
const symbols = ['BTC', 'ETH', 'SOL', 'XRP'];

export function PaperBotPanel() {
  const { i18n } = useTranslation();
  const words = text[i18n.language.startsWith('kk') ? 'kk' : i18n.language.startsWith('en') ? 'en' : 'ru'];
  const [state, setState] = useState<PaperState | null>(null), [error, setError] = useState(false), [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => void window.desktop.invoke('paper:status', undefined).then(next => { if (active) { setState(next); setError(false); } }).catch(() => { if (active) setError(true); });
    load();
    const timer = setInterval(load, 3000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  const toggle = async () => {
    setBusy(true);
    try { setState(await window.desktop.invoke('paper:control', !state?.enabled)); setError(false); }
    catch { setError(true); }
    finally { setBusy(false); }
  };
  const position = state?.position;

  return <Card className="mt-6 p-6">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-semibold">{words.title} · USD-M · ICT + SMC H1 → M5</h2><Button disabled={!state || busy} onClick={() => void toggle()}>{state?.enabled ? words.pause : words.start}</Button></div>
    <p className="mt-2 text-sm text-muted">{words.lead}</p>
    <div className="my-4 flex flex-wrap gap-6"><strong>{words.balance}: {state?.balance.toFixed(4) ?? '—'} USDT</strong><span>{rules.join(' · ')}</span></div>
    <p className="text-sm">{symbols.join(' · ')}</p><p role="status" className="my-3 text-sm">{error ? words.error : state?.status}</p>
    {position && <div className="rounded-lg border border-line p-3"><strong>{words.position} · {position.symbol} · {position.side.toUpperCase()}</strong><p>Entry {position.entry.toFixed(6)} · SL {position.stop} · TP {position.target}</p><p>Qty {position.quantity} · Margin {position.margin.toFixed(4)} USDT · Risk {position.risk.toFixed(4)} USDT</p></div>}
    <h3 className="mt-4 font-medium">{words.journal} · {state?.history.length ?? 0}</h3><div className="max-h-64 overflow-auto"><table className="w-full text-left text-sm"><thead><tr><th>UTC</th><th>Symbol</th><th>Side</th><th>Exit</th><th>Net P&amp;L</th></tr></thead><tbody>{state?.history.map(trade => <tr key={trade.id}><td>{new Date(trade.closed! * 1000).toISOString().slice(0,19)}</td><td>{trade.symbol}</td><td>{trade.side}</td><td>{trade.reason}</td><td>{trade.pnl?.toFixed(4)} USDT</td></tr>)}</tbody></table>{!state?.history.length && <p className="py-3 text-muted">{words.empty}</p>}</div>
    <p className="mt-4 text-xs text-muted">{words.fine}</p>
  </Card>;
}

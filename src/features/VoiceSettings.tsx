import { useEffect, useState, type FormEvent } from 'react';
import { useAppStore } from '../store/app';
import type { VoiceStatus } from '../../shared/voice';
import { Button, Card } from '../components/ui';
const texts = {
  kk: { hear: 'Claude сені қалай естиді', hearBody: 'Сөзді әріптермен шатастырмай тану үшін үлкенірек Whisper моделін қос. Бір рет жүктеледі (шамамен 1,6 ГБ), кейін осы компьютерде интернетсіз жұмыс істейді. Дәлірек, бірақ жауап бірнеше секунд кешірек келуі мүмкін.', hearOn: 'Дәл тануды жүктеп қосу', hearOff: 'Жылдам модельге қайту', small: 'жылдам модель', big: 'дәл модель', loading: 'Жүктеліп жатыр, бағдарламаны жаппа…', hearBad: 'Жүктелмеді. Интернетті тексеріп, қайта бас.', see: 'Видео көру: ', title: 'Микрофон және видео', now: 'Қазір: ', ms: 'субтитр мен кадрлар', ai: 'Gemini видеоны толық көреді', body: 'YouTube видеодан стратегия үйренгенде Claude видеоны толық көруі үшін өз Google Gemini кілтіңді қос (міндетті емес). Лимиті мен бағасы Google шотыңа байланысты. Кілт осы компьютерде Windows шифрымен сақталады.', get: 'Кілт алу: aistudio.google.com/apikey', key: 'Gemini API кілті', save: 'Сақтау', remove: 'Кілтті өшіру', bad: 'Кілт дұрыс емес.', ok: 'Сақталды.' },
  ru: { hear: 'Как Claude тебя слышит', hearBody: 'Чтобы слова распознавались целиком, а не путались буквы, включи большую модель Whisper. Скачивается один раз (около 1,6 ГБ), дальше работает на этом компьютере без интернета. Точнее, но ответ может приходить на несколько секунд позже.', hearOn: 'Скачать и включить точное распознавание', hearOff: 'Вернуть быструю модель', small: 'быстрая модель', big: 'точная модель', loading: 'Скачивается, не закрывай программу…', hearBad: 'Не скачалось. Проверь интернет и нажми ещё раз.', see: 'Просмотр видео: ', title: 'Микрофон и видео', now: 'Сейчас: ', ms: 'субтитры и кадры', ai: 'Gemini смотрит видео целиком', body: 'Чтобы Claude смотрел видео с YouTube целиком, когда учится стратегии, добавь свой ключ Google Gemini (необязательно). Лимиты и цена зависят от твоего аккаунта Google. Ключ хранится на этом компьютере, зашифрован Windows.', get: 'Получить ключ: aistudio.google.com/apikey', key: 'Ключ Gemini API', save: 'Сохранить', remove: 'Удалить ключ', bad: 'Неверный ключ.', ok: 'Сохранено.' },
  en: { hear: 'How Claude hears you', hearBody: 'To recognise whole words instead of mixed-up letters, turn on the bigger Whisper model. It downloads once (about 1.6 GB) and then works on this computer without internet. More accurate, but the answer may come a few seconds later.', hearOn: 'Download and use precise recognition', hearOff: 'Back to the fast model', small: 'fast model', big: 'precise model', loading: 'Downloading, keep the app open…', hearBad: 'The download failed. Check the internet and try again.', see: 'Watching videos: ', title: 'Microphone and video', now: 'Now: ', ms: 'subtitles and frames', ai: 'Gemini watches the whole video', body: 'To let Claude watch whole YouTube videos when it learns a strategy, add your own Google Gemini key (optional). Limits and price depend on your Google account. The key is stored on this computer, encrypted by Windows.', get: 'Get a key: aistudio.google.com/apikey', key: 'Gemini API key', save: 'Save', remove: 'Remove key', bad: 'The key is not valid.', ok: 'Saved.' },
};
export function VoiceSettings() {
  const text = texts[useAppStore(s => s.settings?.language ?? 'ru')];
  const [on, setOn] = useState(false), [key, setKey] = useState(''), [note, setNote] = useState<'ok' | 'bad' | null>(null);
  useEffect(() => { void window.desktop.invoke('voice:cloud-status', undefined).then(r => { if (r.ok) setOn(r.value.configured); }).catch(() => {}); }, []);
  const [hear, setHear] = useState<VoiceStatus | null>(null), [failed, setFailed] = useState(false), loading = !!hear && hear.phase !== 'idle';
  useEffect(() => {
    const read = () => void window.desktop.invoke('voice:status', undefined).then(r => { if (r.ok) setHear(r.value); }).catch(() => {});
    read(); if (!loading) return; const timer = window.setInterval(read, 2500); return () => window.clearInterval(timer);
  }, [loading]);
  async function precise(value: boolean) { setFailed(false); const r = await window.desktop.invoke('voice:setup', { precise: value }).catch(() => null); if (r?.ok) setHear(r.value); else setFailed(true); }
  async function save(value: string) {
    const r = await window.desktop.invoke('voice:cloud-key', { key: value }).catch(() => null);
    if (!r?.ok) { setNote('bad'); return; }
    setOn(r.value.configured); setKey(''); setNote(r.value.configured ? 'ok' : null);
  }
  return <Card className="mt-6 p-6" data-testid="voice-settings">
    <h2 className="text-sm font-semibold">{text.title}</h2>
    <h3 className="mt-4 text-sm font-semibold">{text.hear}</h3>
    <p className="mt-2 text-sm">{text.now}<strong>{hear?.precise ? text.big : text.small}</strong></p>
    <p className="mt-2 max-w-[70ch] text-xs leading-5 text-muted">{text.hearBody}</p>
    <div className="mt-3"><Button type="button" variant={hear?.precise ? 'ghost' : undefined} disabled={loading || !hear} onClick={() => void precise(!hear?.precise)}>{hear?.precise ? text.hearOff : text.hearOn}</Button></div>
    {(loading || failed || hear?.error) && <p role="status" className="mt-2 text-xs text-muted">{loading ? text.loading : text.hearBad}</p>}
    <p className="mt-5 text-sm">{text.see}<strong>{on ? text.ai : text.ms}</strong></p>
    <p className="mt-2 max-w-[70ch] text-xs leading-5 text-muted">{text.body}</p>
    <a className="mt-2 inline-block text-xs underline" href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">{text.get}</a>
    <form className="voice-key" onSubmit={(e: FormEvent) => { e.preventDefault(); if (key.trim()) void save(key); }}>
      <input type="password" autoComplete="off" value={key} aria-label={text.key} placeholder={text.key} onChange={e => { setKey(e.target.value); setNote(null); }} />
      <Button type="submit" disabled={!key.trim()}>{text.save}</Button>
      {on && <Button type="button" variant="ghost" onClick={() => void save('')}>{text.remove}</Button>}
    </form>
    {note && <p role="status" className={`mt-2 text-xs ${note === 'bad' ? 'text-loss' : 'text-muted'}`}>{text[note]}</p>}
  </Card>;
}

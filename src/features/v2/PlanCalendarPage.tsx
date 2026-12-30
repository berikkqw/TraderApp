import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Modal, Textarea } from '../../components/ui';
import type { DayNote } from '../../../shared/workspace';
import { MonthCalendar, monthOf, todayIso } from './common';

export function PlanCalendarPage() {
  const { t, i18n } = useTranslation();
  const [month, setMonth] = useState(monthOf(todayIso()));
  const [notes, setNotes] = useState<DayNote[]>([]), [open, setOpen] = useState<string | null>(null);
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    void window.desktop.invoke('workspace:notes', { month }).then(r => { if (alive && r.ok) setNotes(r.value); }).catch(() => undefined);
    return () => { alive = false; };
  }, [month]);
  const byDate = new Map(notes.map(n => [n.date, n]));
  function select(date: string) { setOpen(date); setText(byDate.get(date)?.text ?? ''); setError(''); }
  async function save(value: string) {
    if (!open || busy) return;
    setBusy(true); setError('');
    try {
      const r = await window.desktop.invoke('workspace:note-save', { date: open, text: value });
      if (!r.ok) { setError(t('v2.common.failed')); return; }
      setNotes(list => [...list.filter(n => n.date !== open), ...(r.value ? [r.value] : [])].sort((a, b) => a.date.localeCompare(b.date)));
      setOpen(null);
    } catch { setError(t('v2.common.failed')); } finally { setBusy(false); }
  }
  return <section className="mt-6" data-testid="v2-plan">
    <MonthCalendar big month={month} onMonth={setMonth} selected={open} onSelect={select}
      renderDay={date => { const note = byDate.get(date); return note ? <span className="v2-day-note">{note.text}</span> : null; }} />
    {open && <Modal title={`${t('v2.plan.title')} · ${new Date(`${open}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', weekday: 'long' })}`} busy={busy} onClose={() => setOpen(null)}>
      <div className="mt-2 space-y-3">
        <Textarea autoFocus rows={10} className="w-full" placeholder={t('v2.plan.placeholder')} value={text} onChange={e => setText(e.target.value)} maxLength={20000} />
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <div className="flex justify-between gap-2">
          {byDate.has(open) ? <Button variant="ghost" disabled={busy} onClick={() => void save('')}>{t('v2.common.delete')}</Button> : <span />}
          <div className="flex gap-2"><Button onClick={() => setOpen(null)}>{t('v2.common.cancel')}</Button><Button variant="primary" disabled={busy || !text.trim()} onClick={() => void save(text)}>{t('v2.common.save')}</Button></div>
        </div>
      </div>
    </Modal>}
  </section>;
}

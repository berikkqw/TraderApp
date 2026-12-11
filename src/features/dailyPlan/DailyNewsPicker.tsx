import { Button, Checkbox } from '../../components/ui';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { NewsEvent } from '../../../shared/journalCalendar';
import type { DailyPlanInput } from '../../../shared/tradePlans';
import { calendarDateAt } from '../../domain/calendar';
import { useNavigationStore } from '../../store/navigation';
import { formatZoned, utcLabel } from '../archive/common';
import { secondaryClass } from './common';

type NewsLinks = DailyPlanInput['news'];
export function DailyNewsPicker({ date, value, onChange }: { date: string; value: NewsLinks; onChange(value: NewsLinks): void }) {
  const { t, i18n } = useTranslation();
  const [events, setEvents] = useState<NewsEvent[]>([]); const [linked, setLinked] = useState<NewsEvent[]>([]);
  const [offset, setOffset] = useState(0); const [failed, setFailed] = useState(false); const [loading, setLoading] = useState(false); const [reload, setReload] = useState(0);
  const currentValue = useRef(value); currentValue.current = value;
  const change = useRef(onChange); change.current = onChange;
  const linkedKey = JSON.stringify(value.flatMap(item => item.eventId ? [item.eventId] : []).sort());
  useEffect(() => {
    let current = true; setLoading(true); setFailed(false);
    const ids = JSON.parse(linkedKey) as string[];
    void Promise.all([window.desktop.invoke('news:list', { dateFrom: date, dateTo: date }),
      Promise.all(ids.map(id => window.desktop.invoke('news:get', { id })))])
      .then(([list, details]) => {
        if (!current) return;
        if (!list.ok || details.some(item => !item.ok && item.error !== 'NEWS_NOT_FOUND')) { setFailed(true); return; }
        setOffset(list.value.utcOffsetMinutes); setEvents(list.value.events); setLinked(details.flatMap(item => item.ok ? [item.value] : []));
        const missing = new Set(ids.filter((_, index) => !details[index]!.ok));
        // A deleted event keeps its authored warning text, just as the database cleanup does.
        if (missing.size) change.current(currentValue.current.map(item => item.eventId && missing.has(item.eventId) ? { ...item, eventId: null } : item));
      }).catch(() => { if (current) setFailed(true); }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [date, linkedKey, reload]);
  const label = (event: NewsEvent) => `${formatZoned(event.scheduledAt, offset, i18n.language)} · ${event.currency} · ${event.title}`;
  return <section className="rounded-xl border border-line p-4" data-testid="daily-news-picker">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="text-sm font-medium">{t('dailyPlan.linkedNews')}</h3><Button type="button" disabled={loading} onClick={() => setReload(reload + 1)} className={secondaryClass}>{t('dailyPlan.newsRefresh')}</Button></div>
    <p className="mt-2 text-xs text-muted">{t('dailyPlan.newsTimezone', { offset: utcLabel(offset) })}</p>
    {failed && <p role="alert" className="mt-3 text-sm text-loss">{t('dailyPlan.newsLoadError')}</p>}
    <ul className="mt-3 space-y-2">{value.map((item, index) => {
      const event = linked.find(event => event.id === item.eventId);
      return <li key={item.eventId ?? `detached-${index}`} className="flex flex-wrap items-center gap-3 rounded-lg bg-canvas p-3 text-xs">
        <span className="min-w-0 flex-1 break-words">{event ? label(event) : item.text}{!item.eventId && <span className="ml-2 text-muted">({t('dailyPlan.newsDeleted')})</span>}</span>
        {event && <Button type="button" className={secondaryClass} onClick={() => useNavigationStore.getState().navigate({ page: 'calendar', date: calendarDateAt(event.scheduledAt, offset), eventId: event.id })}>{t('dailyPlan.newsOpenCalendar')}</Button>}
        <Button type="button" data-testid="daily-news-unlink" className={secondaryClass} onClick={() => onChange(value.filter((_, position) => position !== index))}>{t('dailyPlan.newsUnlink')}</Button>
      </li>;
    })}</ul>
    <fieldset disabled={loading || failed} className="mt-4 space-y-2"><legend className="mb-2 text-xs text-muted">{t('dailyPlan.newsAvailable')}</legend>
      {!loading && !failed && !events.length && <p className="text-xs text-muted">{t('dailyPlan.newsNone')}</p>}
      {events.map(event => <label key={event.id} className="flex items-start gap-2 text-sm"><Checkbox type="checkbox" data-testid={`daily-news-event-${event.id}`} className="mt-1 accent-accent" checked={value.some(item => item.eventId === event.id)} onChange={change => onChange(change.target.checked ? [...value, { eventId: event.id, text: label(event) }] : value.filter(item => item.eventId !== event.id))} /><span className="break-words">{label(event)} · {t(`calendar.impacts.${event.impact}`)}</span></label>)}
    </fieldset>
  </section>;
}

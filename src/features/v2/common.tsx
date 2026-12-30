import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

export const pad = (n: number) => String(n).padStart(2, '0');
export const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const monthOf = (date: string) => date.slice(0, 7);
export function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number); const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export function money(minor: number | null | undefined, currency: string, language: string): string {
  if (minor == null) return '—';
  return `${new Intl.NumberFormat(language === 'en' ? 'en-US' : language === 'kk' ? 'kk-KZ' : 'ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(minor / 100)} ${currency}`;
}

/** Monday-first month grid. `big` gives tall day cells for the planning calendar. */
export function MonthCalendar({ month, onMonth, selected, onSelect, renderDay, big = false }: {
  month: string; onMonth(month: string): void; selected?: string | null; onSelect(date: string): void;
  renderDay?(date: string): ReactNode; big?: boolean;
}) {
  const { t } = useTranslation();
  const months = t('v2.months', { returnObjects: true }) as string[];
  const weekdays = t('v2.weekdays', { returnObjects: true }) as string[];
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
  const offset = (first.getDay() + 6) % 7, today = todayIso();
  const cells: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${pad(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return <div className="v2-calendar" data-big={big || undefined}>
    <div className="v2-calendar-head">
      <button type="button" aria-label="‹" onClick={() => onMonth(shiftMonth(month, -1))}><ChevronLeft size={18} /></button>
      <h2>{months[m - 1]} {y}</h2>
      <button type="button" aria-label="›" onClick={() => onMonth(shiftMonth(month, 1))}><ChevronRight size={18} /></button>
      <button type="button" className="v2-today" onClick={() => { onMonth(monthOf(today)); onSelect(today); }}>{t('v2.plan.today')}</button>
    </div>
    <div className="v2-calendar-grid">
      {weekdays.map(day => <div key={day} className="v2-weekday">{day}</div>)}
      {cells.map((date, index) => date
        ? <button key={date} type="button" className="v2-day" data-today={date === today || undefined} data-selected={date === selected || undefined} onClick={() => onSelect(date)}>
            <span className="v2-day-number">{Number(date.slice(8))}</span>{renderDay?.(date)}
          </button>
        : <div key={`empty-${index}`} className="v2-day v2-day-empty" />)}
    </div>
  </div>;
}

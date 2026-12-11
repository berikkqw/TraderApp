import { Drawer, Modal } from '../../components/ui';
import { useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { IpcChannel, IpcContract } from '../../../shared/ipc';
export { Field, inputClass, primaryClass, secondaryClass, today } from '../dailyPlan/common';
export { utcLabel } from '../archive/common';

export function JournalDialog({ title, children, onClose, busy = false, drawer = false, testId }: { title: string; children: ReactNode; onClose(): void; busy?: boolean; drawer?: boolean; testId: string }) {
  const Surface = drawer ? Drawer : Modal;
  return <Surface title={title} onClose={onClose} busy={busy} testId={testId} className="max-w-2xl">{children}</Surface>;
}

export function CalendarErrorNotice({ error }: { error: string | null }) {
  const { t } = useTranslation(); return error ? <p role="alert" className="my-4 rounded-lg border border-loss/20 bg-loss/5 p-3 text-sm text-loss">{t(`journalCalendarErrors.${error}`, { defaultValue: t('journalCalendarErrors.UNKNOWN') })}</p> : null;
}
export function displayDate(date: string, language: string): string { return new Date(`${date}T12:00:00Z`).toLocaleDateString(language === 'kk' ? 'kk-KZ' : 'ru-RU', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }); }
type Channel = Extract<IpcChannel, `journal:${string}` | `calendar:${string}` | `news:${string}`>;
export function useJournalAction() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null); const pending = useRef(false);
  async function run<C extends Channel>(channel: C, request: IpcContract[C]['request']): Promise<IpcContract[C]['response'] | null> {
    if (pending.current) return null; pending.current = true; setBusy(true); setError(null);
    try { const result = await window.desktop.invoke(channel, request); if (!result.ok) setError(result.error); return result; }
    catch { setError('JOURNAL_CALENDAR_FAILED'); return null; }
    finally { pending.current = false; setBusy(false); }
  }
  return { run, busy, error, setError };
}

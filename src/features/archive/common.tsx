import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ArchiveError } from '../../../shared/archive';
import type { IpcChannel, IpcContract } from '../../../shared/ipc';
export { Field, inputClass, primaryClass, secondaryClass, decimal } from '../dailyPlan/common';

type Channel = Extract<IpcChannel, `archive:${string}` | `mistakes:${string}`>;
export function useArchiveAction() {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<ArchiveError | null>(null);
  const pending = useRef(false);
  async function run<C extends Channel>(channel: C, request: IpcContract[C]['request']): Promise<IpcContract[C]['response'] | null> {
    if (pending.current) return null;
    pending.current = true; setBusy(true); setError(null);
    try { const result = await window.desktop.invoke(channel, request); if (!result.ok) setError(result.error); return result; }
    catch { setError('ARCHIVE_FAILED'); return null; }
    finally { pending.current = false; setBusy(false); }
  }
  return { busy, error, setError, run };
}
export function ArchiveErrorNotice({ error }: { error: ArchiveError | null }) {
  const { t } = useTranslation();
  return error ? <p role="alert" className="my-4 rounded-lg border border-loss/20 bg-loss/5 p-3 text-sm text-loss">{error==='PROP_HISTORY_LOCKED'?t('prop.historyLocked'):t(`archive.errors.${error}`)}</p> : null;
}
export function utcLabel(minutes: number): string { return `UTC${minutes < 0 ? '−' : '+'}${String(Math.floor(Math.abs(minutes) / 60)).padStart(2, '0')}:${String(Math.abs(minutes) % 60).padStart(2, '0')}`; }
export function formatZoned(value: string, minutes: number, language: string): string {
  return new Date(Date.parse(value) + minutes * 60000).toLocaleString(language, { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}
export function toZonedInput(value: string, minutes: number): string { return new Date(Date.parse(value) + minutes * 60000).toISOString().slice(0, 23); }
export function fromZonedInput(value: string, minutes: number): string { return new Date(Date.parse(`${value}Z`) - minutes * 60000).toISOString(); }

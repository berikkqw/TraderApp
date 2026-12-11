import { Button } from '../../components/ui';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { secondaryClass } from './common';

export function JournalImages({ ids, previews = {}, onRemove, busy = false }: { ids: string[]; previews?: Record<string, string>; onRemove?(id: string): void; busy?: boolean }) {
  const { t } = useTranslation(); const [loaded, setLoaded] = useState<Record<string, string>>({}); const [failed, setFailed] = useState<string[]>([]);
  const key = ids.join(',');
  useEffect(() => {
    let current = true;
    for (const id of ids) if (!loaded[id] && !previews[id]) void window.desktop.invoke('journal:image', { id }).then(result => {
      if (!current) return;
      if (result.ok) setLoaded(value => ({ ...value, [id]: result.value.preview })); else setFailed(value => [...new Set([...value, id])]);
    }).catch(() => { if (current) setFailed(value => [...new Set([...value, id])]); });
    return () => { current = false; };
  }, [key]);
  return <div className="grid gap-3 sm:grid-cols-2" data-testid="journal-images">{ids.map((id, index) => <div key={id} className="min-w-0 rounded-xl border border-line bg-canvas/50 p-3">{(previews[id] ?? loaded[id]) ? <img src={previews[id] ?? loaded[id]} alt={`${t('journal.attachments')} ${index + 1}`} className="max-h-72 w-full rounded object-contain" /> : <p role={failed.includes(id) ? 'alert' : 'status'} className="p-4 text-sm text-muted">{t(failed.includes(id) ? 'journal.imageError' : 'journal.loading')}</p>}{onRemove && <Button type="button" disabled={busy} onClick={() => onRemove(id)} data-testid="journal-remove-image" className={`${secondaryClass} mt-3 w-full`}>{t('journal.removeImage')}</Button>}</div>)}</div>;
}

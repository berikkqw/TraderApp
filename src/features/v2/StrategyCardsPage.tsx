import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Film, Pencil, Plus, Trash2, X } from 'lucide-react';
import { Button, Input, Modal, Textarea } from '../../components/ui';
import { videoUrl, type StrategyCard } from '../../../shared/workspace';

type Draft = { id?: string; title: string; body: string; video: string | null };

export function StrategyCardsPage() {
  const { t } = useTranslation();
  const [cards, setCards] = useState<StrategyCard[]>([]), [loaded, setLoaded] = useState(false);
  const [viewing, setViewing] = useState<StrategyCard | null>(null), [draft, setDraft] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { void window.desktop.invoke('workspace:cards', undefined).then(r => { if (r.ok) setCards(r.value); setLoaded(true); }).catch(() => setLoaded(true)); }, []);
  async function pickVideo() {
    if (!draft || busy) return;
    setBusy(true); setError('');
    try { const r = await window.desktop.invoke('workspace:pick-video', undefined); if (!r.ok) setError(t('v2.common.failed')); else if (r.value) setDraft(d => d && ({ ...d, video: r.value })); }
    catch { setError(t('v2.common.failed')); } finally { setBusy(false); }
  }
  async function save() {
    if (!draft || busy || !draft.title.trim()) return;
    setBusy(true); setError('');
    try {
      const r = await window.desktop.invoke('workspace:card-save', { ...(draft.id ? { id: draft.id } : {}), title: draft.title, body: draft.body, video: draft.video });
      if (!r.ok) { setError(t('v2.common.failed')); return; }
      setCards(list => [r.value, ...list.filter(c => c.id !== r.value.id)]); setDraft(null); setViewing(r.value);
    } catch { setError(t('v2.common.failed')); } finally { setBusy(false); }
  }
  async function remove(card: StrategyCard) {
    if (!window.confirm(t('v2.common.confirmDelete'))) return;
    const r = await window.desktop.invoke('workspace:card-delete', { id: card.id }).catch(() => null);
    if (r?.ok) { setCards(list => list.filter(c => c.id !== card.id)); setViewing(null); }
  }
  return <section className="mt-6 space-y-5" data-testid="v2-strategies">
    <div className="flex justify-end"><Button variant="primary" onClick={() => { setDraft({ title: '', body: '', video: null }); setError(''); }}><Plus size={16} />{t('v2.cards.add')}</Button></div>
    {loaded && !cards.length && <div className="v2-empty"><p>{t('v2.cards.noCards')}</p></div>}
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {cards.map(card => <button key={card.id} type="button" className="v2-card v2-card-button text-left" onClick={() => setViewing(card)}>
        <h3 className="font-semibold">{card.title}</h3>
        <p className="v2-clamp mt-2 text-sm text-muted">{card.body || '—'}</p>
        {card.video && <span className="v2-badge mt-3"><Film size={12} />{t('v2.cards.hasVideo')}</span>}
      </button>)}
    </div>
    {viewing && !draft && <Modal title={viewing.title} className="max-w-3xl" onClose={() => setViewing(null)}>
      <div className="mt-2 space-y-4">
        {viewing.video && <video className="w-full rounded-xl bg-black" controls preload="metadata" src={videoUrl(viewing.video)} />}
        <p className="whitespace-pre-wrap text-sm leading-6">{viewing.body}</p>
        <div className="flex justify-between gap-2">
          <Button variant="ghost" onClick={() => void remove(viewing)}><Trash2 size={14} />{t('v2.common.delete')}</Button>
          <Button onClick={() => { setDraft({ id: viewing.id, title: viewing.title, body: viewing.body, video: viewing.video }); setError(''); }}><Pencil size={14} />{t('v2.common.edit')}</Button>
        </div>
      </div>
    </Modal>}
    {draft && <Modal title={draft.id ? t('v2.common.edit') : t('v2.cards.add')} busy={busy} className="max-w-2xl" onClose={() => setDraft(null)}>
      <div className="mt-2 space-y-3">
        <label className="block space-y-1.5 text-xs text-muted"><span>{t('v2.cards.title')}</span><Input maxLength={120} value={draft.title} onChange={e => setDraft({ ...draft, title: e.target.value })} /></label>
        <label className="block space-y-1.5 text-xs text-muted"><span>{t('v2.cards.body')}</span><Textarea rows={9} className="w-full" maxLength={50000} placeholder={t('v2.cards.bodyPlaceholder')} value={draft.body} onChange={e => setDraft({ ...draft, body: e.target.value })} /></label>
        <div className="space-y-1.5 text-xs text-muted"><span>{t('v2.cards.video')}</span>
          {draft.video ? <div className="flex items-center gap-2"><video className="h-24 rounded-lg bg-black" src={videoUrl(draft.video)} preload="metadata" /><Button variant="ghost" onClick={() => setDraft({ ...draft, video: null })}><X size={14} />{t('v2.cards.removeVideo')}</Button></div>
            : <div className="flex items-center gap-3"><Button disabled={busy} onClick={() => void pickVideo()}><Film size={14} />{t('v2.cards.addVideo')}</Button><span>{t('v2.cards.videoHint')}</span></div>}
        </div>
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <div className="flex justify-end gap-2"><Button onClick={() => setDraft(null)}>{t('v2.common.cancel')}</Button><Button variant="primary" disabled={busy || !draft.title.trim()} onClick={() => void save()}>{t('v2.common.save')}</Button></div>
      </div>
    </Modal>}
  </section>;
}

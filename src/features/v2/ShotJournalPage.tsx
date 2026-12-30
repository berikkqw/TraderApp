import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, RotateCw, Trash2 } from 'lucide-react';
import { Button, Input, Modal, Select, Textarea } from '../../components/ui';
import type { JournalShot, JournalShotInput } from '../../../shared/workspace';
import { MonthCalendar, monthOf, todayIso } from './common';

const blank = (date: string): JournalShotInput => ({ date, imageId: '', symbol: '', side: null, entry: '', stop: '', target: '', result: '', reason: '' });

function ShotCard({ shot, preview, onDelete }: { shot: JournalShot; preview: string | undefined; onDelete(): void }) {
  const { t } = useTranslation();
  const [flipped, setFlipped] = useState(false);
  return <div className="v2-flip" data-flipped={flipped || undefined}>
    <div className="v2-flip-inner">
      <button type="button" className="v2-flip-face v2-flip-front" onClick={() => setFlipped(true)} aria-label={t('v2.journal.flip')}>
        {preview ? <img src={preview} alt={shot.symbol || 'screenshot'} /> : <span className="text-xs text-muted">…</span>}
        {shot.symbol && <span className="v2-shot-tag">{shot.symbol}{shot.side ? ` · ${shot.side.toUpperCase()}` : ''}</span>}
      </button>
      <div className="v2-flip-face v2-flip-back">
        <div className="flex items-center justify-between gap-2"><strong className="truncate">{shot.symbol || '—'}</strong>{shot.side && <span className={shot.side === 'buy' ? 'text-profit' : 'text-loss'}>{shot.side.toUpperCase()}</span>}</div>
        <dl className="v2-shot-prices"><dt>{t('v2.journal.entry')}</dt><dd>{shot.entry || '—'}</dd><dt>{t('v2.journal.stop')}</dt><dd>{shot.stop || '—'}</dd><dt>{t('v2.journal.target')}</dt><dd>{shot.target || '—'}</dd><dt>{t('v2.journal.result')}</dt><dd>{shot.result || '—'}</dd></dl>
        <p className="v2-shot-reason">{shot.reason || '—'}</p>
        <div className="mt-auto flex justify-between"><button type="button" className="v2-icon" onClick={onDelete} aria-label={t('v2.common.delete')}><Trash2 size={14} /></button><button type="button" className="v2-icon" onClick={() => setFlipped(false)} aria-label={t('v2.journal.flip')}><RotateCw size={14} /></button></div>
      </div>
    </div>
  </div>;
}

export function ShotJournalPage() {
  const { t, i18n } = useTranslation();
  const [month, setMonth] = useState(monthOf(todayIso())), [selected, setSelected] = useState(todayIso());
  const [shots, setShots] = useState<JournalShot[]>([]), [previews, setPreviews] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<JournalShotInput | null>(null), [draftPreview, setDraftPreview] = useState('');
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  useEffect(() => { let alive = true; void window.desktop.invoke('workspace:shots', { month }).then(r => { if (alive && r.ok) setShots(r.value); }).catch(() => undefined); return () => { alive = false; }; }, [month]);
  const today = shots.filter(s => s.date === selected);
  useEffect(() => {
    for (const shot of today) if (!previews[shot.imageId]) void window.desktop.invoke('journal:image', { id: shot.imageId }).then(r => { if (r.ok) setPreviews(p => ({ ...p, [shot.imageId]: r.value.preview })); }).catch(() => undefined);
  }, [today, previews]);
  const counts = new Map<string, number>(); for (const s of shots) counts.set(s.date, (counts.get(s.date) ?? 0) + 1);
  async function pick() {
    setBusy(true); setError('');
    try { const r = await window.desktop.invoke('journal:upload-image', undefined); if (!r.ok) setError(t('v2.common.failed')); else if (r.value) { const picture = r.value; setDraft(d => d && ({ ...d, imageId: picture.id })); setDraftPreview(picture.preview); setPreviews(p => ({ ...p, [picture.id]: picture.preview })); } }
    catch { setError(t('v2.common.failed')); } finally { setBusy(false); }
  }
  async function save() {
    if (!draft?.imageId || busy) return;
    setBusy(true); setError('');
    try { const r = await window.desktop.invoke('workspace:shot-save', draft); if (!r.ok) { setError(t('v2.common.failed')); return; } setShots(list => [...list, r.value]); setDraft(null); }
    catch { setError(t('v2.common.failed')); } finally { setBusy(false); }
  }
  async function remove(id: string) {
    if (!window.confirm(t('v2.common.confirmDelete'))) return;
    const r = await window.desktop.invoke('workspace:shot-delete', { id }).catch(() => null);
    if (r?.ok) setShots(list => list.filter(s => s.id !== id));
  }
  const field = (key: 'symbol' | 'entry' | 'stop' | 'target' | 'result', label: string) => draft && <label className="block space-y-1.5 text-xs text-muted"><span>{label}</span><Input value={draft[key]} maxLength={key === 'result' ? 80 : 40} onChange={e => setDraft({ ...draft, [key]: e.target.value })} /></label>;
  return <section className="mt-6 grid gap-6 xl:grid-cols-[380px_minmax(0,1fr)]" data-testid="v2-journal">
    <MonthCalendar month={month} onMonth={setMonth} selected={selected} onSelect={date => { setSelected(date); setMonth(monthOf(date)); }}
      renderDay={date => counts.get(date) ? <span className="v2-day-count">{counts.get(date)}</span> : null} />
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3"><h2 className="font-semibold">{new Date(`${selected}T12:00:00`).toLocaleDateString(i18n.language, { day: 'numeric', month: 'long', weekday: 'long' })}</h2>
        <Button variant="primary" onClick={() => { setDraft(blank(selected)); setDraftPreview(''); setError(''); }}><ImagePlus size={16} />{t('v2.journal.add')}</Button></div>
      {!today.length && <div className="v2-empty"><p>{t('v2.journal.noShots')}</p></div>}
      <div className="v2-shots">{today.map(shot => <ShotCard key={shot.id} shot={shot} preview={previews[shot.imageId]} onDelete={() => void remove(shot.id)} />)}</div>
    </div>
    {draft && <Modal title={t('v2.journal.add')} busy={busy} className="max-w-2xl" onClose={() => setDraft(null)}>
      <div className="mt-2 space-y-3">
        {draftPreview ? <img src={draftPreview} alt="" className="max-h-56 w-full rounded-xl object-contain bg-canvas" /> : <Button disabled={busy} onClick={() => void pick()}><ImagePlus size={14} />{t('v2.journal.pick')}</Button>}
        <div className="grid gap-3 sm:grid-cols-3">
          {field('symbol', t('v2.journal.symbol'))}
          <label className="block space-y-1.5 text-xs text-muted"><span>{t('v2.journal.side')}</span><Select value={draft.side ?? ''} onChange={e => setDraft({ ...draft, side: e.target.value === 'buy' || e.target.value === 'sell' ? e.target.value : null })}><option value="">{t('v2.journal.none')}</option><option value="buy">BUY</option><option value="sell">SELL</option></Select></label>
          {field('result', t('v2.journal.result'))}{field('entry', t('v2.journal.entry'))}{field('stop', t('v2.journal.stop'))}{field('target', t('v2.journal.target'))}
        </div>
        <label className="block space-y-1.5 text-xs text-muted"><span>{t('v2.journal.reason')}</span><Textarea rows={4} className="w-full" maxLength={5000} value={draft.reason} onChange={e => setDraft({ ...draft, reason: e.target.value })} /></label>
        {error && <p role="alert" className="text-sm text-loss">{error}</p>}
        <div className="flex justify-end gap-2"><Button onClick={() => setDraft(null)}>{t('v2.common.cancel')}</Button><Button variant="primary" disabled={busy || !draft.imageId} onClick={() => void save()}>{t('v2.common.save')}</Button></div>
      </div>
    </Modal>}
  </section>;
}

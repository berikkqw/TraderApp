import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, Check, Plus, X } from 'lucide-react';
import type { MistakeNote } from '../../../shared/workspace';

/** The trader's own "never again" list, always in view on the overview. */
export function MistakesBoard() {
  const { t } = useTranslation();
  const [notes, setNotes] = useState<MistakeNote[]>([]);
  const [editing, setEditing] = useState<string | 'new' | null>(null), [text, setText] = useState('');
  const [error, setError] = useState(''), input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const load = () => void window.desktop.invoke('workspace:mistakes', undefined).then(r => { if (r.ok) setNotes(r.value); }).catch(() => undefined);
    load();
    window.addEventListener('tumar:mistakes-changed', load);
    return () => window.removeEventListener('tumar:mistakes-changed', load);
  }, []);
  useEffect(() => { if (editing) input.current?.focus(); }, [editing]);

  function start(id: string | 'new', value = '') { setEditing(id); setText(value); setError(''); }
  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!editing) return;
    const value = text.trim();
    if (!value) { setEditing(null); return; }
    const r = await window.desktop.invoke('workspace:mistake-save', editing === 'new' ? { text: value } : { id: editing, text: value }).catch(() => null);
    if (!r?.ok) { setError(t('v2.common.failed')); return; }
    setNotes(list => editing === 'new' ? [...list, r.value] : list.map(n => (n.id === r.value.id ? r.value : n)));
    setEditing(null);
  }
  async function remove(id: string) {
    const r = await window.desktop.invoke('workspace:mistake-delete', { id }).catch(() => null);
    if (r?.ok) setNotes(list => list.filter(n => n.id !== id));
  }
  const field = <form onSubmit={e => void save(e)} className="v3-mistake-form">
    <input ref={input} value={text} maxLength={300} placeholder={t('v2.mistakes.placeholder')} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Escape') setEditing(null); }} />
    <button type="submit" aria-label={t('v2.common.save')}><Check size={15} /></button>
  </form>;

  return <section className="v3-mistakes" aria-label={t('v2.mistakes.title')} data-testid="mistakes-board">
    <header><AlertTriangle size={18} /><h2>{t('v2.mistakes.title')}</h2>
      {editing !== 'new' && <button type="button" className="v3-mistake-add" onClick={() => start('new')}><Plus size={14} />{t('v2.mistakes.add')}</button>}</header>
    {!notes.length && editing !== 'new' && <p className="v3-mistake-empty">{t('v2.mistakes.empty')}</p>}
    <ul>
      {notes.map(n => <li key={n.id}>
        {editing === n.id ? field : <>
          <button type="button" className="v3-mistake-text" onClick={() => start(n.id, n.text)}>{n.text}</button>
          <button type="button" className="v3-mistake-del" aria-label={t('v2.common.delete')} onClick={() => void remove(n.id)}><X size={14} /></button>
        </>}
      </li>)}
      {editing === 'new' && <li>{field}</li>}
    </ul>
    {error && <p role="alert" className="text-xs text-loss">{error}</p>}
  </section>;
}

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, FileVideo, GraduationCap, Link2, PenLine, Trash2 } from 'lucide-react';
import { YOUTUBE_URL, type LearnStatus, type SkillError, type StrategyDraft, type StrategySkill } from '../../../shared/skills';
import type { HearLanguage } from '../../../shared/voice';
import { chooseStrategy, strategiesChanged, useStrategies } from './strategyChoice';

/** "Teach" tab: Claude learns a strategy from a video and keeps it as a skill. */
export function SkillsTab({ language }: { language: HearLanguage }) {
  const { t } = useTranslation();
  const [skills, setSkills] = useState<StrategySkill[]>([]);
  const [status, setStatus] = useState<LearnStatus | null>(null);
  const [error, setError] = useState<SkillError | null>(null);
  const [url, setUrl] = useState(''), [note, setNote] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null), [installing, setInstalling] = useState(false);
  const { chosen } = useStrategies();
  const [writing, setWriting] = useState(false), [title, setTitle] = useState(''), [body, setBody] = useState('');
  const busy = !!status && status.stage !== 'idle', draft = status?.draft ?? null;

  const load = useCallback(async () => { const r = await window.desktop.invoke('skills:list', undefined); if (r.ok) { setSkills(r.value); strategiesChanged(); } }, []);
  const poll = useCallback(async () => {
    const r = await window.desktop.invoke('skills:status', undefined);
    if (!r.ok) return;
    setStatus(prev => {
      if (prev && prev.stage !== 'idle' && r.value.stage === 'idle') {
        void load();
        if (r.value.error) setError(r.value.error);
      }
      return r.value;
    });
  }, [load]);
  useEffect(() => { void load(); void poll(); }, [load, poll]);
  useEffect(() => { if (!busy) return; const timer = window.setInterval(() => void poll(), 1500); return () => window.clearInterval(timer); }, [busy, poll]);
  useEffect(() => {
    if (!installing) return;
    const timer = window.setInterval(async () => {
      const r = await window.desktop.invoke('voice:status', undefined);
      if (r.ok && r.value.phase === 'idle') { setInstalling(false); setError(r.value.error ? 'FAILED' : null); }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [installing]);

  async function learn(source: 'file' | 'youtube') {
    setError(null); setNote(null);
    const r = await window.desktop.invoke('skills:learn', source === 'file' ? { source, language } : { source, url: url.trim(), language });
    if (!r.ok) { if (r.error !== 'CANCELLED') setError(r.error); return; }
    setStatus(r.value); if (source === 'youtube') setUrl('');
    window.dispatchEvent(new Event('claude:learning'));
  }
  async function saveDraft(title: string, markdown: string) {
    const r = await window.desktop.invoke('skills:draft-save', { title, markdown });
    if (!r.ok) { setError(r.error); return; }
    setStatus(v => v && { ...v, draft: null }); setNote(t('v2.ai.skills.done', { title: r.value.title })); chooseStrategy(r.value.id); void load();
  }
  async function dropDraft() { await window.desktop.invoke('skills:draft-discard', undefined); setStatus(v => v && { ...v, draft: null }); }
  function submit(event: FormEvent) { event.preventDefault(); if (YOUTUBE_URL.test(url.trim())) void learn('youtube'); else setError('BAD_URL'); }
  async function install() {
    setError(null);
    const r = await window.desktop.invoke('voice:setup', undefined);
    if (r.ok) setInstalling(true); else setError('FAILED');
  }
  async function toggle(skill: StrategySkill) {
    const r = await window.desktop.invoke('skills:toggle', { id: skill.id, enabled: !skill.enabled });
    if (r.ok) { setSkills(list => list.map(s => (s.id === skill.id ? r.value : s))); strategiesChanged(); }
  }
  async function remove(id: string) {
    setConfirmId(null);
    const r = await window.desktop.invoke('skills:delete', { id });
    if (r.ok) { setSkills(list => list.filter(s => s.id !== id)); strategiesChanged(); } else setError(r.error);
  }
  async function write(event: FormEvent) {
    event.preventDefault(); setError(null); setNote(null);
    const r = await window.desktop.invoke('skills:create', { title, body });
    if (!r.ok) { setError(r.error); return; }
    setTitle(''); setBody(''); setWriting(false); setNote(t('v2.ai.skills.done', { title: r.value.title })); chooseStrategy(r.value.id); void load();
  }
  async function exportSkill(id: string) {
    const r = await window.desktop.invoke('skills:export', { id });
    if (r.ok && r.value) setNote(t('v2.ai.skills.exported', { path: r.value })); else if (!r.ok) setError(r.error);
  }

  return <div className="claude-skills">
    {draft && !busy && <DraftCard key={draft.id} draft={draft} note={status?.note ?? null} onSave={saveDraft} onDrop={() => void dropDraft()} />}
    <p className="claude-skills-intro">{t('v2.ai.skills.intro')}</p>
    <form className="claude-skills-url" onSubmit={submit}>
      <Link2 size={16} aria-hidden="true" />
      <input type="url" value={url} placeholder="https://youtube.com/watch?v=…" aria-label={t('v2.ai.skills.url')} onChange={e => setUrl(e.target.value)} disabled={busy} />
      <button type="submit" disabled={busy || !url.trim()}>{t('v2.ai.skills.learnUrl')}</button>
    </form>
    <button type="button" className="claude-skills-file" disabled={busy} onClick={() => void learn('file')}><FileVideo size={15} />{t('v2.ai.skills.learnFile')}</button>

    <button type="button" className="claude-skills-file" aria-expanded={writing} onClick={() => setWriting(v => !v)}><PenLine size={15} />{t('v2.ai.skills.write')}</button>
    {writing && <form className="claude-skills-write" onSubmit={write}>
      <input value={title} maxLength={120} placeholder={t('v2.ai.skills.writeTitle')} aria-label={t('v2.ai.skills.writeTitle')} onChange={e => setTitle(e.target.value)} />
      <textarea rows={6} value={body} maxLength={20000} placeholder={t('v2.ai.skills.writeBody')} aria-label={t('v2.ai.skills.writeBody')} onChange={e => setBody(e.target.value)} />
      <button type="submit" disabled={!title.trim() || body.trim().length < 20}>{t('v2.ai.skills.writeSave')}</button>
    </form>}

    {busy && status && <div className="claude-setup" aria-live="polite">
      <strong>{t(`v2.ai.skills.stage.${status.stage}`)}{status.progress != null ? ` · ${Math.round(status.progress * 100)}%` : '…'}</strong>
      {status.progress != null ? <span className="claude-progress"><span style={{ transform: `scaleX(${status.progress})` }} /></span> : <span className="claude-setup-bar" />}
      <div className="tumar-action-buttons"><button type="button" className="is-ghost" onClick={() => void window.desktop.invoke('skills:cancel', undefined).then(() => poll())}>{t('v2.ai.skills.cancel')}</button></div>
    </div>}
    {installing && <div className="claude-setup"><strong>{t('v2.ai.skills.setupBusy')}</strong><span className="claude-setup-bar" /></div>}
    {error && <div className="tumar-error" role="alert">{t(`v2.ai.skills.errors.${error}`)}
      {error === 'NEEDS_SETUP' && !installing && <button type="button" className="claude-inline-button" onClick={() => void install()}>{t('v2.ai.skills.setup')}</button>}</div>}
    {note && <p className="claude-skills-note">{note}</p>}

    <h3 className="claude-skills-title"><GraduationCap size={15} aria-hidden="true" />{t('v2.ai.skills.list')}</h3>
    {!skills.length && <p className="claude-skills-empty">{t('v2.ai.skills.empty')}</p>}
    <ul className="claude-skills-list">
      {[...skills].reverse().map(skill => <li key={skill.id} data-off={!skill.enabled || undefined} data-chosen={chosen?.id === skill.id || undefined}>
        <div className="claude-skill-head">
          <strong>{skill.title}</strong>
          <label className="claude-check"><input type="checkbox" checked={skill.enabled} onChange={() => void toggle(skill)} />{t('v2.ai.skills.enabled')}</label>
        </div>
        <p>{skill.description}</p>
        <div className="claude-skill-foot">
          {skill.enabled && <button type="button" className="is-choice" aria-pressed={chosen?.id === skill.id} onClick={() => chooseStrategy(skill.id)}>{t(chosen?.id === skill.id ? 'v2.ai.skills.chosen' : 'v2.ai.skills.choose')}</button>}
          <span title={skill.source}>{skill.source}</span>
          <button type="button" onClick={() => void exportSkill(skill.id)} title={t('v2.ai.skills.export')}><Download size={13} />{t('v2.ai.skills.export')}</button>
          {confirmId === skill.id
            ? <button type="button" className="is-danger" onClick={() => void remove(skill.id)}>{t('v2.ai.skills.confirmDelete')}</button>
            : <button type="button" onClick={() => setConfirmId(skill.id)} aria-label={t('v2.ai.skills.delete')}><Trash2 size={13} /></button>}
        </div>
      </li>)}
    </ul>
  </div>;
}

/** What Claude understood from the video: read it, fix it, then save or drop it. */
function DraftCard({ draft, note, onSave, onDrop }: { draft: StrategyDraft; note: SkillError | null; onSave(title: string, markdown: string): Promise<void>; onDrop(): void }) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(draft.title), [rules, setRules] = useState(draft.markdown), [saving, setSaving] = useState(false);
  const card = useRef<HTMLElement>(null);
  useEffect(() => { void card.current?.scrollIntoView({ block: 'start' }); }, []);
  return <section ref={card} className="claude-draft" data-testid="strategy-draft">
    <small>{t(`v2.ai.skills.engine.${draft.engine}`)}</small>
    <input value={title} maxLength={120} aria-label={t('v2.ai.skills.writeTitle')} onChange={e => setTitle(e.target.value)} />
    <p>{draft.summary}</p>
    {note && <p className="claude-draft-note">{t(`v2.ai.skills.errors.${note}`)}</p>}
    <details><summary>{t('v2.ai.skills.fullRules')}</summary><textarea rows={12} value={rules} maxLength={40000} aria-label={t('v2.ai.skills.fullRules')} onChange={e => setRules(e.target.value)} /></details>
    <div><button type="button" className="is-main" disabled={saving || !title.trim() || rules.trim().length < 20} onClick={() => { setSaving(true); void onSave(title, rules).finally(() => setSaving(false)); }}>{t('v2.ai.skills.writeSave')}</button>
      <button type="button" onClick={onDrop}>{t('v2.ai.skills.drop')}</button></div>
  </section>;
}

import { Button, Input, Select, Textarea } from '../../components/ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalEntry, JournalInput } from '../../../shared/journalCalendar';
import { CalendarErrorNotice, Field, inputClass, JournalDialog, primaryClass, secondaryClass, today, useJournalAction } from './common';
import { JournalImages } from './JournalImages';

export function JournalEditor({ entry, date, onClose, onSaved }: { entry?: JournalEntry; date?: string; onClose(): void; onSaved(entry: JournalEntry): Promise<void> }) {
  const { t } = useTranslation(); const action = useJournalAction();
  const [value, setValue] = useState<JournalInput>(() => ({ date: entry?.date ?? date ?? today(), mood: entry?.mood ?? 3, marketNotes: entry?.marketNotes ?? '', wentWell: entry?.wentWell ?? '', wentWrong: entry?.wentWrong ?? '', lessons: entry?.lessons ?? '', tags: entry?.tags ?? [], attachmentIds: entry?.attachmentIds ?? [] }));
  const [tags, setTags] = useState(value.tags.join(', ')); const [previews, setPreviews] = useState<Record<string, string>>({});
  async function save() {
    const payload = { ...value, tags: [...new Set(tags.split(',').map(tag => tag.trim()).filter(Boolean))] };
    const result = entry ? await action.run('journal:update', { ...payload, id: entry.id, expectedUpdatedAt: entry.updatedAt }) : await action.run('journal:create', payload);
    if (result?.ok) { await onSaved(result.value); onClose(); }
  }
  async function addImage() {
    const result = await action.run('journal:upload-image', undefined);
    if (result?.ok && result.value) { const image = result.value; setPreviews(current => ({ ...current, [image.id]: image.preview })); setValue(current => ({ ...current, attachmentIds: [...current.attachmentIds, image.id] })); }
  }
  return <JournalDialog title={t(entry ? 'journal.editEntry' : 'journal.newEntry')} testId="journal-editor" onClose={onClose} busy={action.busy}><form onSubmit={event => { event.preventDefault(); void save(); }}>
    <fieldset disabled={action.busy} className="space-y-5"><div className="grid gap-4 sm:grid-cols-2"><Field id="journal-date" label={t('journal.date')}><Input id="journal-date" type="date" required min="1900-01-01" max="9999-12-31" value={value.date} onChange={event => setValue({ ...value, date: event.target.value })} className={inputClass} /></Field><Field id="journal-mood" label={t('journal.mood')} hint={t('journal.moodHint')}><Select id="journal-mood" value={value.mood} onChange={event => setValue({ ...value, mood: Number(event.target.value) })} className={inputClass}>{[1, 2, 3, 4, 5].map(mood => <option key={mood} value={mood}>{mood} / 5</option>)}</Select></Field></div>
    {(['marketNotes', 'wentWell', 'wentWrong', 'lessons'] as const).map(key => <Field key={key} id={`journal-${key}`} label={t(`journal.${key}`)}><Textarea id={`journal-${key}`} rows={3} maxLength={10000} value={value[key]} onChange={event => setValue({ ...value, [key]: event.target.value })} className={inputClass} /></Field>)}
    <Field id="journal-tags" label={t('journal.tags')} hint={t('journal.tagsHint')}><Input id="journal-tags" maxLength={850} value={tags} onChange={event => setTags(event.target.value)} className={inputClass} /></Field>
    <section><h3 className="text-sm text-muted">{t('journal.attachments')} ({value.attachmentIds.length}/10)</h3><p className="mb-3 mt-1 text-xs text-muted">{t('journal.attachmentHint')}</p><JournalImages ids={value.attachmentIds} previews={previews} busy={action.busy} onRemove={id => setValue(current => ({ ...current, attachmentIds: current.attachmentIds.filter(item => item !== id) }))} /><Button type="button" data-testid="journal-add-image" onClick={() => void addImage()} disabled={value.attachmentIds.length >= 10} className={`${secondaryClass} mt-3`}>{t('journal.addImage')}</Button></section>
    </fieldset><CalendarErrorNotice error={action.error} /><div className="mt-6 flex justify-end gap-3"><Button type="button" disabled={action.busy} onClick={onClose} className={secondaryClass}>{t('journal.cancel')}</Button><Button variant="primary" type="submit" data-testid="journal-save" disabled={action.busy} className={primaryClass}>{t(action.busy ? 'journal.saving' : 'journal.save')}</Button></div>
  </form></JournalDialog>;
}

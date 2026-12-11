import { useEffect,useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { CalendarNote } from '../../../shared/assistantActions';
import { Button } from '../../components/ui';
export function CalendarNotes({date}:{date:string}) {
  const {t}=useTranslation();const [notes,setNotes]=useState<CalendarNote[]>([]),[error,setError]=useState(false),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
  useEffect(()=>{let active=true;void window.desktop.invoke('calendar:notes',{date}).then(r=>{if(active){setError(!r.ok);if(r.ok)setNotes(r.value);}}).catch(()=>{if(active)setError(true);});return()=>{active=false;};},[date,revision]);
  useEffect(()=>{const refresh=()=>setRevision(v=>v+1);window.addEventListener('assistant-data-changed',refresh);return()=>window.removeEventListener('assistant-data-changed',refresh);},[]);
  return <section><h3 className="font-semibold">{t('automation.notes')}</h3>{error&&<p role="alert">{t('automation.failed')}</p>}{!notes.length&&<p className="text-sm text-muted">{t('automation.noNotes')}</p>}{notes.map(note=><article key={note.id} className="my-2 rounded-xl border border-line p-3"><p className="whitespace-pre-wrap break-words text-sm">{note.text}</p><Button disabled={busy} onClick={async()=>{if(!window.confirm(t('automation.deleteConfirm')))return;setBusy(true);try{const r=await window.desktop.invoke('calendar:note-delete',{id:note.id});setError(!r.ok);if(r.ok)setRevision(v=>v+1);}catch{setError(true);}finally{setBusy(false);}}}>{t('automation.delete')}</Button></article>)}<Button onClick={()=>setRevision(v=>v+1)}>{t('automation.refresh')}</Button></section>;
}

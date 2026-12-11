import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Send } from 'lucide-react';
import { Button, Card, Input, Select } from '../../components/ui';
import { telegramText } from '../../i18n/telegram';
import type { TelegramError, TelegramLanguage, TelegramStatus } from '../../../shared/telegram';

export function TelegramSettings() {
  const {i18n}=useTranslation(),language=i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru';
  const t=telegramText[language];
  const [status,setStatus]=useState<TelegramStatus|null>(null),[token,setToken]=useState(''),[chat,setChat]=useState('');
  const [enabled,setEnabled]=useState(false),[messageLanguage,setMessageLanguage]=useState<TelegramLanguage>(language);
  const [busy,setBusy]=useState(false),[error,setError]=useState<TelegramError|null>(null),[saved,setSaved]=useState(false);
  useEffect(()=>{
    let active=true,initialized=false;
    const refresh=async()=>{try{const r=await window.desktop.invoke('telegram:status',undefined);if(!active)return;if(r.ok){setStatus(r.value);if(!initialized){initialized=true;setChat(r.value.chat);setEnabled(r.value.enabled);setMessageLanguage(r.value.language);}}else setError(r.error);}catch{if(active)setError('FAILED');}};
    void refresh();const timer=setInterval(()=>void refresh(),5000);
    return()=>{active=false;clearInterval(timer);};
  },[]);
  async function act(action:'save'|'pause'|'forget') {
    setBusy(true);setSaved(false);setError(null);
    try {
      const r=action==='save'?await window.desktop.invoke('telegram:configure',{...(token.trim()?{token:token.trim()}:{}),chat:chat.trim(),enabled,language:messageLanguage})
        :await window.desktop.invoke(action==='pause'?'telegram:disable':'telegram:forget',undefined);
      if(r.ok){setStatus(r.value);setEnabled(r.value.enabled);setChat(r.value.chat);setToken('');setSaved(action==='save');}else setError(r.error);
    }catch{setError('FAILED');}finally{setBusy(false);}
  }
  return <Card className="mt-6 space-y-4 p-5" data-testid="telegram-settings">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="flex items-center gap-2 font-semibold"><Send size={16}/>{t.title}</h2><span role="status" className={`text-xs ${status?.enabled?'text-accent':'text-muted'}`}>{!status?t.loading:status.enabled?t.active:t.inactive}</span></div>
    <form onSubmit={e=>{e.preventDefault();void act('save');}} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2"><label className="space-y-1 text-xs">{t.token}<Input data-testid="telegram-token" type="password" autoComplete="new-password" spellCheck={false} maxLength={200} value={token} onChange={e=>{setToken(e.target.value);setSaved(false);}} disabled={busy}/><span className="block text-muted">{status?.hasToken?t.stored:t.missing}</span></label>
      <label className="space-y-1 text-xs">{t.chat}<Input data-testid="telegram-chat" placeholder="@channel_name / -100…" maxLength={100} spellCheck={false} value={chat} onChange={e=>{setChat(e.target.value);setSaved(false);}} disabled={busy}/></label></div>
      <div className="flex flex-wrap items-center gap-4"><label className="flex items-center gap-2 text-sm"><input type="checkbox" data-testid="telegram-enabled" checked={enabled} onChange={e=>{setEnabled(e.target.checked);setSaved(false);}} disabled={busy}/>{t.enabled}</label><Select aria-label="Telegram language" value={messageLanguage} onChange={e=>setMessageLanguage(e.target.value as TelegramLanguage)} disabled={busy}><option value="kk">Қазақша</option><option value="ru">Русский</option><option value="en">English</option></Select></div>
      <div className="flex flex-wrap gap-2"><Button type="submit" data-testid="telegram-save" disabled={busy||!status||!chat.trim()||(!token.trim()&&!status.hasToken)}>{t.save}</Button><Button type="button" disabled={busy||!status?.enabled} onClick={()=>void act('pause')}>{t.pause}</Button><Button type="button" disabled={busy||!status?.hasToken} onClick={()=>void act('forget')}>{t.forget}</Button></div>
    </form>
    {saved&&<p role="status" className="text-xs text-accent">{t.saved}</p>}
    {(error||status?.lastError)&&<p role="alert" className="text-xs text-warning">{t.errors[(error??status!.lastError)!]}</p>}
    {status?.channelTitle&&<p className="text-xs text-muted">@{status.botUsername} → {status.channelTitle}{status.lastSentAt?` · ${t.last}: ${new Date(status.lastSentAt).toLocaleString(i18n.language)}`:''} · {t.pending}: {status.pending}{status.uncertain?` · ${t.uncertain}: ${status.uncertain}`:''}</p>}
    <details className="text-xs text-muted"><summary className="cursor-pointer">{t.help}</summary><ol className="my-3 list-decimal space-y-2 pl-5">{t.steps.map(step=><li key={step}>{step}</li>)}</ol><p>{t.scope}</p></details>
  </Card>;
}

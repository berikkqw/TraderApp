import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Download, RefreshCw } from 'lucide-react';
import type { UpdateState } from '../../shared/appUpdates';
import { Button, Card } from '../components/ui';
export function UpdateSettings() {
  const {t}=useTranslation(); const [state,setState]=useState<UpdateState|null>(null);const [failed,setFailed]=useState(false);const [confirm,setConfirm]=useState(false);
  useEffect(()=>{let active=true;const refresh=()=>{void window.desktop.invoke('update:status',undefined).then(s=>{if(active)setState(s);}).catch(()=>{if(active)setFailed(true);});};refresh();const timer=setInterval(refresh,1000);return()=>{active=false;clearInterval(timer);};},[]);
  async function act(channel:'update:check'|'update:download'|'update:install') {setFailed(false);setConfirm(false);try{setState(await window.desktop.invoke(channel,undefined));}catch{setFailed(true);}}
  const busy=state&&['checking','downloading','installing'].includes(state.phase);
  return <Card title={t('updates.title')} className="mt-6" data-testid="update-settings">
    <div className="flex flex-wrap items-center justify-between gap-3"><span className="text-sm">TraderApp {state?.current??'…'}{state?.available&&` → ${state.available}`}</span>
    <Button disabled={!state||!!busy||state.phase==='ready'} onClick={()=>void act('update:check')}><RefreshCw size={16}/>{t('updates.check')}</Button></div>
    {state&&<p role="status" className="my-3 text-sm text-muted">{t('updates.'+state.phase)}{state.phase==='downloading'&&` ${state.percent}%`}</p>}
    {(failed||state?.error)&&<p role="alert" className="my-3 text-sm text-loss">{t('updates.errors.'+(state?.error??'network'))}</p>}
    {state?.available&&!busy&&state.phase!=='ready'&&<Button disabled={!state.packaged} onClick={()=>void act('update:download')}><Download size={16}/>{t('updates.download')}</Button>}
    {state&&!state.packaged&&<p className="my-2 text-xs text-muted">{t('updates.errors.development')}</p>}
    {state?.phase==='ready'&&<div className="space-y-3">{confirm?<><p className="text-sm">{t('updates.confirm')}</p><Button variant="primary" onClick={()=>void act('update:install')}>{t('updates.restart')}</Button><Button onClick={()=>setConfirm(false)}>{t('accounts.cancel')}</Button></>:<Button variant="primary" onClick={()=>setConfirm(true)}>{t('updates.restart')}</Button>}</div>}
  </Card>;
}

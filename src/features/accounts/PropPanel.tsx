import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { PropRules, PropState } from '../../../shared/propAccounts';
import type { AccountSummary } from '../../../shared/accounts';
import { Button, Card, Input, Select, Textarea } from '../../components/ui';
import { InfoNote } from '../../components/ui/InfoNote';
import { Modal } from './Modal';
import { useAccountsStore } from '../../store/accounts';

export function PropFields({value,onChange}:{value:PropRules;onChange(v:PropRules):void}) {
  const {t}=useTranslation();
  return <div className="space-y-4">
    <InfoNote>{t('prop.defaults')}</InfoNote>
    <div className="grid gap-3 sm:grid-cols-2">
      {(['company','phase'] as const).map(k=><label key={k} className="space-y-1 text-xs text-muted">{t(`prop.${k}`)}<Input required={k==='company'} maxLength={120} value={value[k]} onChange={e=>onChange({...value,[k]:e.target.value})}/></label>)}
      {(['payoutDays','traderSharePercent','dailyLossPercent','maxLossPercent','profitTargetPercent','maxRiskPercent','minTradingDays','utcOffsetMinutes','resetHour'] as const).map(k=><label key={k} className="space-y-1 text-xs text-muted">{t(`prop.${k}`)}<Input type="number" required step={['payoutDays','minTradingDays','utcOffsetMinutes','resetHour'].includes(k)?1:0.01} value={Number.isNaN(value[k])?'':value[k]} onChange={e=>onChange({...value,[k]:e.target.value===''?NaN:Number(e.target.value)})}/></label>)}
      <label className="space-y-1 text-xs text-muted">{t('prop.drawdownMode')}<Select value={value.drawdownMode} onChange={e=>onChange({...value,drawdownMode:e.target.value as PropRules['drawdownMode']})}>{(['static','trailing'] as const).map(v=><option key={v} value={v}>{t(`prop.${v}`)}</option>)}</Select></label>
      <label className="space-y-1 text-xs text-muted">{t('prop.dailyBasis')}<Select value={value.dailyBasis} onChange={e=>onChange({...value,dailyBasis:e.target.value as PropRules['dailyBasis']})}>{(['initial','dayStart'] as const).map(v=><option key={v} value={v}>{t(`prop.${v}`)}</option>)}</Select></label>
    </div>
    <label className="block space-y-1 text-xs text-muted">{t('prop.notes')}<Textarea value={value.notes} maxLength={5000} onChange={e=>onChange({...value,notes:e.target.value})}/></label>
  </div>;
}
export function PropPanel({account}:{account:AccountSummary}) {
  const {t}=useTranslation(); const [data,setData]=useState<PropState|null>(null),[error,setError]=useState(''),[revision,refresh]=useState(0);
  const [editing,setEditing]=useState<PropRules|null>(null),[payout,setPayout]=useState(false),[busy,setBusy]=useState(false);
  useEffect(()=>{let active=true;async function load(){try{const r=await window.desktop.invoke('prop:get',{accountId:account.id});if(active){if(r.ok){setData(r.value);setError('');}else setError(r.error);}}catch{if(active)setError('PROP_FAILED');}} void load();const timer=setInterval(()=>void load(),60000);return()=>{active=false;clearInterval(timer);};},[account,revision]);
  const money=(n:number)=>`${(n/100).toLocaleString(undefined,{minimumFractionDigits:2,maximumFractionDigits:2})} ${account.currency}`;
  async function save(){if(!data||busy)return;setBusy(true);try{const r=editing?await window.desktop.invoke('prop:update',{accountId:account.id,cycleId:data.cycle.id,rules:editing}):await window.desktop.invoke('prop:payout',{accountId:account.id,cycleId:data.cycle.id,expectedBalanceMinor:data.metrics.balanceMinor,expectedPayoutMinor:data.metrics.distributableMinor,expectedTraderMinor:data.metrics.traderMinor});if(!r.ok){setError(r.error);return;}setData(r.value);setEditing(null);setPayout(false);setError('');await useAccountsStore.getState().applyExternalDetails(await window.desktop.invoke('accounts:get',{id:account.id}));}catch{setError('PROP_FAILED');}finally{setBusy(false);}}
  if(!data) return error?<p role="alert" className="text-loss">{t(`prop.errors.${error}`)} <Button onClick={()=>refresh(v=>v+1)}>{t('accounts.retry')}</Button></p>:null;
  const m=data.metrics;
  return <Card className="space-y-4 p-5" data-testid="prop-panel">
    <div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-semibold">{t('prop.title')} · {data.rules.company}</h3><p className="text-xs text-muted">{data.rules.phase} · {t('prop.due',{date:new Date(m.dueAt).toLocaleDateString()})}</p></div><Button onClick={()=>setEditing(data.rules)}>{t('prop.rules')}</Button></div>
    <div className="grid gap-3 sm:grid-cols-3">{(['cycleProfitMinor','equityMinor','dailyRemainingMinor','overallRemainingMinor','targetMinor','tradingDays'] as const).map(k=><div key={k}><p className="text-xs text-muted">{t(`prop.${k}`)}</p><strong className={m[k]<0?'text-loss':''}>{k==='tradingDays'?`${m[k]} / ${data.rules.minTradingDays}`:money(m[k])}</strong></div>)}</div>
    {m.warnings.map(w=><p key={w} className="text-xs text-warning" role="status">{t(`prop.${w}`)}</p>)}
    <InfoNote>{t('prop.monitoring')} {t('prop.historyLocked')}</InfoNote>
    {data.rules.notes&&<details><summary className="text-xs cursor-pointer">{t('prop.notes')}</summary><p className="whitespace-pre-wrap text-sm">{data.rules.notes}</p></details>}
    <p className="text-sm">{t('prop.split',{total:money(m.distributableMinor),trader:money(m.traderMinor),company:money(m.companyMinor)})}</p>
    <Button variant="primary" disabled={!m.payoutEligible} onClick={()=>setPayout(true)}>{t('prop.payout')}</Button>
    {!m.payoutEligible&&<p className="text-xs text-muted">{t('prop.blocked')}</p>}
    {error&&<p role="alert" className="text-loss text-sm">{t(`prop.errors.${error}`)}</p>}
    <details><summary className="text-sm cursor-pointer">{t('prop.payoutHistory')} ({data.history.filter(c=>c.endedAt).length})</summary><div className="space-y-2 py-3">{data.history.filter(c=>c.endedAt).map(c=><div key={c.id} className="text-xs border-b border-line pb-2">{new Date(c.endedAt!).toLocaleDateString()} · {t('prop.paid')}: {money(c.traderMinor)} · {t('prop.firm')}: {money(c.companyMinor)}</div>)}</div></details>
    {(editing||payout)&&<Modal title={t(editing?'prop.rules':'prop.payout')} busy={busy} onClose={()=>{setEditing(null);setPayout(false);}}><form className="space-y-4" onSubmit={e=>{e.preventDefault();void save();}}>
      {editing?<PropFields value={editing} onChange={setEditing}/>:<><p className="text-sm">{t('prop.payoutConfirm')}</p><p>{t('prop.split',{total:money(m.distributableMinor),trader:money(m.traderMinor),company:money(m.companyMinor)})}</p><strong>{t('prop.remaining',{amount:money(m.balanceMinor-m.distributableMinor)})}</strong></>}
      {error&&<p role="alert" className="text-loss">{t(`prop.errors.${error}`)}</p>}
      <Button variant="primary" disabled={busy} type="submit">{t('accounts.confirmSave')}</Button>
    </form></Modal>}
  </Card>;
}

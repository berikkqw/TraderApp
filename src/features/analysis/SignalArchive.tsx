import { signalModelLabel } from '../../../shared/strategyPresets';
import { PriceLevels } from '../../components/PriceLevels';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Card, Input } from '../../components/ui';
import type { SignalArchiveSnapshot } from '../../../shared/signalArchive';
export function SignalArchive({ revision, expanded = false }: {revision:number;expanded?:boolean}) {
  const {t,i18n}=useTranslation();
  const [date,setDate]=useState(''),[from,setFrom]=useState(''),[to,setTo]=useState('');
  const [query,setQuery]=useState({from:'',to:'',page:1}),[data,setData]=useState<SignalArchiveSnapshot|null>(null),[error,setError]=useState(false),[loading,setLoading]=useState(false),[retry,setRetry]=useState(0);
  useEffect(()=>{let active=true; void window.desktop.invoke('archive:get-sessions',undefined).then(r=>{if(active&&r.ok){const today=new Date(Date.now()+r.value.utcOffsetMinutes*60000).toISOString().slice(0,10);setDate(today);setFrom(today);setTo(today);setQuery({from:today,to:today,page:1});}else if(active)setError(true);}).catch(()=>{if(active)setError(true);});return()=>{active=false;};},[]);
  const refresh=useCallback(()=>setRetry(n=>n+1),[]);
  useEffect(()=>{if(!query.from)return;let active=true;setLoading(true);void window.desktop.invoke('signals:list',query).then(r=>{if(!active)return;if(r.ok){setData(r.value);setError(false);}else setError(true);}).catch(()=>{if(active)setError(true);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[query,revision,retry]);
  const totals=data?.days.reduce((sum,d)=>({zone:sum.zone+d.zone,sweep:sum.sweep+d.sweep,entry:sum.entry+d.entry,buy:sum.buy+d.buy,sell:sum.sell+d.sell}),{zone:0,sweep:0,entry:0,buy:0,sell:0});
  return <Card className="p-5" data-testid="signal-archive"><details open={expanded || undefined}><summary hidden={expanded} className="cursor-pointer text-lg font-semibold">{t('automation.archive')} · {data?.total??'—'}</summary>
    <p className="my-3 text-xs text-muted">{t('automation.scope')}</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();setQuery({from,to,page:1});refresh();}}><label>{t('automation.from')}<Input type="date" required value={from} onChange={e=>setFrom(e.target.value)}/></label><label>{t('automation.to')}<Input type="date" required min={from} value={to} onChange={e=>setTo(e.target.value)}/></label><Button type="submit" disabled={!date||loading}>{t('automation.load')}</Button></form>
    {error&&<p role="alert" className="mt-3 text-loss">{t('automation.failed')}</p>}
    {totals&&<div className="my-4 flex flex-wrap gap-4 text-sm">{(['zone','sweep','entry'] as const).map(k=><span key={k}>{t(`automation.${k}`)} <b>{totals[k]}</b></span>)}<span>BUY <b>{totals.buy}</b> / SELL <b>{totals.sell}</b></span></div>}
    {!!data?.days.length&&<div className="overflow-auto"><table className="w-full text-left text-xs"><thead><tr><th>{t('automation.date')}</th>{(['zone','sweep','entry'] as const).map(k=><th key={k}>{t(`automation.${k}`)}</th>)}</tr></thead><tbody>{data.days.map(d=><tr key={d.date}><td>{d.date}</td><td>{d.zone}</td><td>{d.sweep}</td><td>{d.entry}</td></tr>)}</tbody></table></div>}
    <div className="my-4 max-h-96 space-y-2 overflow-auto">{data?.rows.map(r=><article key={r.id} className="rounded-xl border border-line p-3 text-xs"><b>{r.symbol} · {signalModelLabel(r.event.strategyId,r.event.analyzerId)} · {r.event.zone?.direction.toUpperCase()}</b><p>{r.provider} · {r.timeframe} → {r.confirmation} · {t(`automation.${r.event.stage}`)}</p><time>{new Date((r.event.time+(data.utcOffsetMinutes*60))*1000).toLocaleString(i18n.language,{timeZone:'UTC'})} · UTC{data.utcOffsetMinutes>=0?'+':''}{data.utcOffsetMinutes/60}</time>{r.event.stage==='entry'?<PriceLevels provider={r.provider} symbol={r.symbol} direction={r.event.zone?.direction} signalId={r.id} reference entry={r.event.entry} stopLoss={r.event.stopLoss} takeProfit={r.event.takeProfit}/>:<p>{r.event.stage==='zone'?`${r.event.zone?.low}–${r.event.zone?.high}`:r.event.liquidity}</p>}</article>)}{data&&!data.total&&<p>{t('automation.empty')}</p>}</div>
    <div className="flex items-center gap-3"><Button disabled={loading||query.page<=1} onClick={()=>setQuery(q=>({...q,page:q.page-1}))}>{t('automation.previous')}</Button><span>{query.page}</span><Button disabled={loading||query.page*50>=(data?.total??0)} onClick={()=>setQuery(q=>({...q,page:q.page+1}))}>{t('automation.next')}</Button></div>
  </details></Card>;
}

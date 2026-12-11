import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LayoutGrid, List } from 'lucide-react';
import { emptyArchiveFilters, type ArchiveSnapshot, type ArchiveTrade } from '../../../shared/archive';
import { Button, Card, SegmentedControl } from '../../components/ui';
import { useNavigationStore } from '../../store/navigation';
import { TradeGallery } from '../archive/TradeGallery';
import { TradeCalendar } from '../archive/TradeCalendar';

function Outcome({pnl}:{pnl:number}) {return <span className={`journal-result ${pnl>0?'win':pnl<0?'loss':'be'}`}>{pnl>0?'WIN':pnl<0?'LOSS':'BE'}</span>;}
/** A read-only projection of recorded executions. */
export function JournalExecutions({from,to}:{from:string|null;to:string|null}) {
  const {t,i18n}=useTranslation(),navigate=useNavigationStore(s=>s.navigate);
  const [data,setData]=useState<ArchiveSnapshot|null>(null),[page,setPage]=useState(1),[error,setError]=useState(false),[revision,refresh]=useState(0),[loading,setLoading]=useState(true);
  const [view,setView]=useState<'list'|'gallery'>('gallery'),[calendarMonth,setCalendarMonth]=useState<string|undefined>();
  useEffect(()=>{let active=true;setLoading(true);setError(false);void window.desktop.invoke('archive:list',{...(calendarMonth?{calendarMonth}:{}),filters:{...emptyArchiveFilters,dateFrom:from,dateTo:to},page,pageSize:10,sortBy:'date',sortDirection:'desc',trendPeriod:'week'}).then(r=>{if(active){setError(!r.ok);if(r.ok)setData(r.value);}}).catch(()=>{if(active)setError(true);}).finally(()=>{if(active)setLoading(false);});return()=>{active=false;};},[from,to,page,revision,calendarMonth]);
  const label=i18n.resolvedLanguage==='kk'?{list:'Мәмілелер кестесі',gallery:'Графиктер'}:i18n.resolvedLanguage==='en'?{list:'List overview',gallery:'Chart overview'}:{list:'Список сделок',gallery:'Графики сделок'};
  const money=(trade:ArchiveTrade)=>`${trade.pnlMinor>0?'+':''}${(trade.pnlMinor/100).toLocaleString(i18n.language,{minimumFractionDigits:2,maximumFractionDigits:2})} ${trade.currency}`;
  const open=(trade:ArchiveTrade)=>navigate({page:'archive',tradeId:trade.id});
  return <Card className="p-4 space-y-3" data-testid="journal-executions" aria-busy={loading}>
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{t('prop.tradeJournal')}</h3><Button aria-label={`${t('prop.tradeJournal')} · ${t('journal.refresh')}`} disabled={loading} onClick={()=>refresh(v=>v+1)}>{t('journal.refresh')}</Button></div>
    <div className="flex flex-wrap justify-between gap-3"><SegmentedControl<'list'|'gallery'> value={view} onChange={setView} options={[{value:'list',label:<><List size={14}/>{label.list}</>},{value:'gallery',label:<><LayoutGrid size={14}/>{label.gallery}</>}]}/><details className="compact-info"><summary>{t('dashboard.closedOnly')}</summary><p>{t('prop.journalHint')}</p></details></div>
    {error?<p className="text-loss text-xs" role="alert">{t('accounts.loadError')}</p>:data&&<>
      {!data.trades.length&&<p className="journal-no-data">{t('manualLedger.empty')}</p>}
      {!!data.trades.length&&(view==='list'?<div className="journal-table-wrap"><table className="journal-table"><thead><tr>{['symbol','pnl','closedAt','direction','strategy','account','entry','exit','rMultiple'].map(key=><th key={key} scope="col">{t(`archive.${key}`)}</th>)}</tr></thead><tbody>{data.trades.map(trade=><tr key={trade.id}>
        <td><button type="button" onClick={()=>open(trade)}>{trade.symbol}</button></td>
        <td><Outcome pnl={trade.pnlMinor}/><small className={trade.pnlMinor<0?'!text-loss':'!text-profit'}>{money(trade)}</small></td>
        <td>{new Date(trade.closedAt).toLocaleDateString(i18n.language,{day:'2-digit',month:'short',year:'numeric'})}</td>
        <td><span className={`journal-result ${trade.side==='buy'?'win':'loss'}`}>{trade.side==='buy'?'LONG':'SHORT'}</span></td>
        <td>{trade.strategyName??'—'}{trade.signal&&<small>3/3 · {trade.signal.event.analyzerId.toUpperCase()}</small>}</td><td>{trade.accountName}</td><td>{trade.entry}</td><td>{trade.exitPrice}</td><td>{trade.rMultiple===null?'—':`${trade.rMultiple.toFixed(2)}R`}</td>
      </tr>)}</tbody></table></div>:<TradeGallery trades={data.trades} offset={data.sessions.utcOffsetMinutes} onOpen={tradeId=>navigate({page:'archive',tradeId})} onPhoto={tradeId=>navigate({page:'archive',tradeId,review:true})}/>)}
      {data.total>10&&<div className="flex justify-end gap-3"><Button aria-label={t('journal.previous')} disabled={loading||data.page<=1} onClick={()=>setPage(data.page-1)}>←</Button><span>{data.page} / {Math.ceil(data.total/10)}</span><Button aria-label={t('journal.next')} disabled={loading||data.page*10>=data.total} onClick={()=>setPage(data.page+1)}>→</Button></div>}
      {view==='gallery'&&data.calendar&&<TradeCalendar calendar={data.calendar} busy={loading} onMonth={setCalendarMonth} onOpen={tradeId=>navigate({page:'archive',tradeId})} onDay={date=>navigate({page:'calendar',date})}/>}
    </>}
  </Card>;
}


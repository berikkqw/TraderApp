import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, CalendarDays } from 'lucide-react';
import type { ArchiveCalendar } from '../../../shared/archive';
import { Button } from '../../components/ui';
import { galleryText } from './galleryText';
import { TradeOutcome } from './TradeGallery';

export function TradeCalendar({calendar,busy,onMonth,onOpen,onDay}:{calendar:ArchiveCalendar;busy:boolean;onMonth:(month:string)=>void;onOpen:(id:string)=>void;onDay:(date:string)=>void}) {
  const {t,i18n}=useTranslation(),locale=i18n.language;
  const label=galleryText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  const first=new Date(`${calendar.month}-01T12:00:00Z`);
  const leading=(first.getUTCDay()+6)%7;
  const end=new Date(first);end.setUTCMonth(end.getUTCMonth()+1);end.setUTCDate(0);
  const cells=Math.ceil((leading+end.getUTCDate())/7)*7;
  const move=(amount:number)=>{const next=new Date(first);next.setUTCMonth(next.getUTCMonth()+amount);onMonth(next.toISOString().slice(0,7));};
  return <section className="trade-calendar" data-testid="trade-calendar" aria-busy={busy}>
    <header><div><h3><CalendarDays size={17}/>{label.calendar}</h3><p title={label.hint}>{label.hint}</p></div><div className="trade-calendar-nav">
      <Button title={t('calendar.previousMonth')} aria-label={t('calendar.previousMonth')} disabled={busy||calendar.month==='1900-01'} onClick={()=>move(-1)}><ChevronLeft size={16}/></Button>
      <span data-testid="gallery-calendar-month">{first.toLocaleDateString(locale,{month:'long',year:'numeric',timeZone:'UTC'})}</span>
      <Button title={t('calendar.nextMonth')} aria-label={t('calendar.nextMonth')} disabled={busy||calendar.month==='9999-12'} onClick={()=>move(1)}><ChevronRight size={16}/></Button>
    </div></header>
    <div className="trade-calendar-scroll"><div className="trade-calendar-grid">
      {Array.from({length:7},(_,n)=><div className="trade-calendar-weekday" key={`weekday-${n}`}>{new Date(Date.UTC(2026,0,5+n)).toLocaleDateString(locale,{weekday:'short',timeZone:'UTC'})}</div>)}
      {Array.from({length:cells},(_,index)=>{
        const day=index-leading+1;
        if(day<1||day>end.getUTCDate())return <div className="trade-calendar-cell outside" key={index}/>;
        const date=`${calendar.month}-${String(day).padStart(2,'0')}`,data=calendar.days.find(d=>d.date===date);
        return <div key={date} className="trade-calendar-cell" data-date={date}><span className="trade-calendar-date">{day}</span>
          {data?.trades.map(trade=><button type="button" data-testid="calendar-trade-preview" disabled={busy} key={trade.id} onClick={()=>onOpen(trade.id)} title={`${trade.accountName} · ${trade.symbol}`}>
            <strong>{trade.symbol}</strong><span><TradeOutcome pnl={trade.pnlMinor}/><small className={trade.pnlMinor<0?'text-loss':'text-profit'}>{trade.pnlMinor>0?'+':''}{(trade.pnlMinor/100).toLocaleString(locale,{maximumFractionDigits:2})} {trade.currency}</small></span>
          </button>)}
          {data&&data.total>data.trades.length&&<button type="button" className="trade-calendar-more" disabled={busy} onClick={()=>onDay(date)}>{label.more} +{data.total-data.trades.length}</button>}
        </div>;
      })}
    </div></div>
  </section>;
}

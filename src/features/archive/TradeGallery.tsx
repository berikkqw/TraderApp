import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ImagePlus, ImageOff, ArrowUpRight } from 'lucide-react';
import type { ArchiveTrade } from '../../../shared/archive';
import { signalModelLabel } from '../../../shared/strategyPresets';
import { calendarDateAt } from '../../domain/calendar';
import { galleryText } from './galleryText';

export function TradeOutcome({pnl}:{pnl:number}) {
  return <span className={`journal-result ${pnl>0?'win':pnl<0?'loss':'be'}`}>{pnl>0?'WIN':pnl<0?'LOSS':'BE'}</span>;
}
function TradePhoto({trade}:{trade:ArchiveTrade}) {
  const {t,i18n}=useTranslation();
  const label=galleryText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  const [image,setImage]=useState<{id:string;preview:string}|null>(null),[failed,setFailed]=useState(false);
  useEffect(()=>{
    let active=true;setImage(null);setFailed(false);
    if(trade.screenshotId) void window.desktop.invoke('planning:screenshot',{id:trade.screenshotId}).then(r=>{
      if(active){if(r.ok)setImage(r.value);else setFailed(true);}
    }).catch(()=>{if(active)setFailed(true);});
    return()=>{active=false;};
  },[trade.screenshotId]);
  return <div className="trade-gallery-cover">{image&&image.id===trade.screenshotId
    ? <img src={image.preview} alt={`${trade.symbol} · ${label.photo}`} loading="lazy" onError={()=>{setImage(null);setFailed(true);}}/>
    : <span>{failed?<ImageOff size={24}/>:<ImagePlus size={24}/>}<span>{failed?t('archive.screenshotError'):trade.screenshotId?t('archive.loading'):label.add}</span></span>}</div>;
}
export function TradeGallery({trades,offset,onOpen,onPhoto}:{trades:ArchiveTrade[];offset:number;onOpen:(id:string)=>void;onPhoto?:(id:string)=>void}) {
  const {i18n}=useTranslation();
  const label=galleryText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  return <div className="trade-gallery" data-testid="trade-gallery">{trades.map(trade=>{
    const date=calendarDateAt(trade.closedAt,offset);
    const money=`${trade.pnlMinor>0?'+':''}${(trade.pnlMinor/100).toLocaleString(i18n.language,{minimumFractionDigits:2,maximumFractionDigits:2})} ${trade.currency}`;
    return <article key={trade.id} className="trade-gallery-card" data-testid="trade-gallery-card" data-trade-id={trade.id}>
      <button type="button" className="trade-gallery-open" data-testid="gallery-open" aria-label={`${trade.symbol} · ${date} · ${trade.accountName}`} onClick={()=>onOpen(trade.id)}>
        <TradePhoto trade={trade}/>
        <div className="trade-gallery-meta">
          <div className="trade-gallery-heading"><strong>{trade.symbol}</strong><span className="trade-gallery-side">{trade.side==='buy'?'LONG':'SHORT'} <ArrowUpRight size={13}/></span></div>
          <div className="trade-gallery-result"><TradeOutcome pnl={trade.pnlMinor}/><strong className={trade.pnlMinor<0?'text-loss':trade.pnlMinor>0?'text-profit':'text-muted'}>{money}</strong>{trade.rMultiple!==null&&<span className="text-muted">{trade.rMultiple.toFixed(2)}R</span>}</div>
          <time dateTime={date} title={label.date}>{new Date(`${date}T12:00:00Z`).toLocaleDateString(i18n.language,{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'})}</time>
          <div className="trade-gallery-tags"><span title={trade.strategyName??'—'}>{trade.strategyName??'—'}</span>{trade.signal&&<span>3/3 · {signalModelLabel(trade.signal.event.strategyId,trade.signal.event.analyzerId)}</span>}</div>
          <small title={trade.accountName}>{trade.accountName}</small>
        </div>
      </button>
      {!trade.screenshotId&&onPhoto&&<button type="button" className="trade-gallery-add" data-testid="gallery-add-photo" onClick={()=>onPhoto(trade.id)}><ImagePlus size={14}/>{label.add}</button>}
    </article>;
  })}</div>;
}

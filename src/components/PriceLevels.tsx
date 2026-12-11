import { useRiskDesk } from '../store/riskDesk';
import { riskDeskText } from '../i18n/riskDesk';
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, AlertCircle, Calculator } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { priceText } from '../../shared/priceText';
import { Modal } from './ui';
import { FuturesRiskCalculator } from '../features/lotCalculator/FuturesRiskCalculator';
import { futuresRiskText } from '../i18n/futuresRisk';
import { SignalCostPreview } from './SignalCostPreview';

function CopyPrice({label,value,name}:{label:string;value:number|undefined;name:string}) {
  const {i18n}=useTranslation();
  const labels={kk:['Көшіру','Көшірілді','Көшіру орындалмады'],ru:['Копировать','Скопировано','Не удалось скопировать'],en:['Copy','Copied','Copy failed']}[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  const [state,setState]=useState<0|1|2>(0),timer=useRef<ReturnType<typeof setTimeout>|null>(null);
  const mounted=useRef(true);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;if(timer.current)clearTimeout(timer.current);};},[]);
  if(value===undefined||!Number.isFinite(value)||value<=0)return null;
  async function copy() {
    let ok=false;try{ok=await window.desktop.invoke('clipboard:price',value!);}catch{/* Inline feedback. */}
    if(!mounted.current)return;
    setState(ok?1:2);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>setState(0),2000);
  }
  const Icon=state===1?Check:state===2?AlertCircle:Copy;
  return <span className="inline-flex items-center gap-1.5"><span>{label} {priceText(value)}</span><button type="button" data-testid={`copy-${name}`} title={`${labels[state]} · ${label}`} aria-label={`${labels[state]} · ${label}`} onClick={e=>{e.stopPropagation();void copy();}} className={`inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-line focus-visible:outline focus-visible:outline-2 ${state===2?'text-loss':state===1?'text-accent':'text-muted'}`}><Icon size={13}/></button><span role="status" className="sr-only">{state?labels[state]:''}</span></span>;
}
export function PriceLevels({entry,stopLoss,takeProfit,reference=false,provider,symbol,direction,signalId,completedAt,strategyId}:{entry?:number;stopLoss?:number;takeProfit?:number;reference?:boolean;provider?:string;symbol?:string;direction?:'buy'|'sell';signalId?:string;completedAt?:number;strategyId?:string}) {
  const {t,i18n}=useTranslation(),[riskOpen,setRiskOpen]=useState(false);
  const tracked=useRiskDesk(s=>s.data?.signals.find(v=>signalId?v.id===signalId:completedAt!==undefined&&strategyId!==undefined&&v.provider===provider&&v.symbol===symbol&&v.event.strategyId===strategyId&&v.event.completedAt===completedAt));
  const labels=riskDeskText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  const riskTitle=futuresRiskText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'].title;
  const canEstimate=provider==='binance'&&symbol?.endsWith('USDT')&&[entry,stopLoss,takeProfit].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0);
  return <><div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-xs" data-testid="price-levels">{tracked&&<span data-testid="signal-validity" className={tracked.validity==='active'?'text-accent':'text-warning'}>{labels[tracked.validity]}</span>}<CopyPrice name="entry" label={t(reference?'sequence.reference':'chart.entry')} value={entry}/><CopyPrice name="tp" label="TP" value={takeProfit}/><CopyPrice name="sl" label="SL" value={stopLoss}/>{canEstimate&&<button type="button" data-testid="signal-risk" title={riskTitle} aria-label={riskTitle} className="inline-flex h-7 w-7 items-center justify-center rounded-md hover:bg-line" onClick={e=>{e.stopPropagation();setRiskOpen(true);}}><Calculator size={15}/></button>}</div>{canEstimate&&<SignalCostPreview entry={entry!} stopLoss={stopLoss!} takeProfit={takeProfit!} direction={direction??(stopLoss!>entry!?'sell':'buy')} onOpen={()=>setRiskOpen(true)}/>} {riskOpen&&<Modal title={`${riskTitle} · ${symbol}`} onClose={()=>setRiskOpen(false)}><FuturesRiskCalculator signal={{entry,stopLoss,takeProfit,symbol,direction}}/></Modal>}</>;
}

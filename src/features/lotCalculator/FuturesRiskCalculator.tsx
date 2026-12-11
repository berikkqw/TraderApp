import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Copy, Check } from 'lucide-react';
import { Button, Input, Select } from '../../components/ui';
import { calculateFuturesRisk, type FuturesRiskInput } from '../../domain/futuresRisk';
import { useFuturesRisk } from '../../store/futuresRisk';
import { futuresRiskText } from '../../i18n/futuresRisk';
import { priceText } from '../../../shared/priceText';

export interface RiskSignal {entry?:number;stopLoss?:number;takeProfit?:number;direction?:'buy'|'sell';symbol?:string}
export function FuturesRiskCalculator({signal}:{signal?:RiskSignal}) {
  const {i18n}=useTranslation(),t=futuresRiskText[i18n.resolvedLanguage==='kk'?'kk':i18n.resolvedLanguage==='en'?'en':'ru'];
  const {preferences,set}=useFuturesRisk();
  const [local,setLocal]=useState({entry:signal?.entry?priceText(signal.entry):'',stopLoss:signal?.stopLoss?priceText(signal.stopLoss):'',takeProfit:signal?.takeProfit?priceText(signal.takeProfit):'',available:'',quantityStep:'',minQuantity:'',minNotional:''});
  const [direction,setDirection]=useState<'buy'|'sell'>(signal?.direction??((signal?.stopLoss??0)>(signal?.entry??0)?'sell':'buy'));
  const [copied,setCopied]=useState('');
  const input:FuturesRiskInput={...preferences,...local,direction};
  const result=calculateFuturesRisk(input);
  const field=(key:Exclude<keyof FuturesRiskInput,'direction'>)=><label key={key} className="block space-y-1 text-xs"><span className="text-muted">{t[key]}</span><Input data-testid={`risk-${key}`} inputMode="decimal" autoComplete="off" value={input[key]} onChange={e=>{setCopied('');const value=e.target.value.replace(',','.');if(key in preferences)set(key as keyof typeof preferences,value);else setLocal(v=>({...v,[key]:value}));}}/></label>;
  const money=(v:number)=>new Intl.NumberFormat(i18n.language,{maximumFractionDigits:6}).format(v);
  const row=(key:'notional'|'margin'|'budget'|'loss'|'profit'|'stopFees'|'targetFees'|'fundingCost',v:number)=><div key={key} className="flex justify-between gap-3 border-b border-line py-2"><dt className="text-muted">{t[key]}</dt><dd data-testid={`risk-result-${key}`} className={`font-mono ${key==='profit'?(v>0?'text-accent':'text-loss'):key==='loss'?'text-loss':''}`}>{key==='loss'?'−':''}{money(v)} USDT</dd></div>;
  return <section data-testid="futures-risk" className="space-y-4 text-sm">
    <p className="text-xs text-muted">USD-M · USDT {signal?.symbol?`· ${signal.symbol}`:''}</p>
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{field('deposit')}{field('riskPercent')}{field('leverage')}</div>
    <Select aria-label="Long / Short" value={direction} onChange={e=>{setDirection(e.target.value as 'buy'|'sell');setCopied('');}}><option value="buy">Long</option><option value="sell">Short</option></Select>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{field('entry')}{field('stopLoss')}{field('takeProfit')}</div>
    {signal&&<p className="text-xs text-muted">{t.snapshot}</p>}
    <details><summary className="cursor-pointer text-xs text-muted">{t.advanced}</summary><div className="mt-3 grid grid-cols-2 gap-3">{(['available','entryFee','exitFee','slippage','funding','quantityStep','minQuantity','minNotional'] as const).map(field)}</div><p className="mt-3 text-xs text-muted">{t.assumptions}</p></details>
    {result.ok?<div className="rounded-xl border border-line bg-panel p-4" aria-live="polite">
      <div className="mb-3 flex items-center justify-between gap-3"><div><p className="text-xs text-muted">{t.quantity}</p><strong data-testid="risk-result-quantity" className="font-mono text-xl">{priceText(result.value.quantity)}</strong></div><Button type="button" data-testid="risk-copy" title={t.copy} aria-label={t.copy} onClick={async()=>{const quantity=result.value.quantity;try{setCopied(await window.desktop.invoke('clipboard:price',quantity)?t.copied:t.copyFailed);}catch{setCopied(t.copyFailed);}}}>{copied===t.copied?<Check size={16}/>:<Copy size={16}/>}</Button></div>
      {copied&&<p role="status" className="text-xs">{copied}</p>}
      <dl className="text-xs">{(['budget','notional','margin','loss','profit','stopFees','targetFees','fundingCost'] as const).map(key=>row(key,result.value[key]))}<div className="flex justify-between gap-3 pt-3"><dt>{t.rr}</dt><dd data-testid="risk-result-rr">{money(result.value.rr)}</dd></div></dl>
      {!result.value.filtersKnown&&<p className="mt-3 text-xs text-warning">{t.estimate}</p>}
      {result.value.stopBeyondMargin&&<p role="alert" className="mt-3 text-xs text-warning">{t.liquidation}</p>}
      {result.value.marginLimited&&<p className="mt-3 text-xs text-warning">{t.limited}</p>}
      {result.value.profit<=0&&<p className="mt-3 text-xs text-warning">{t.negative}</p>}
    </div>:<p role="alert" className="text-xs text-warning">{t.errors[result.error]}</p>}
    <p className="text-xs leading-5 text-muted">{t.note}</p>
  </section>;
}

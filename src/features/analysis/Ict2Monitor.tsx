import { useSignalObservation } from './useSignalObservation';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, Button } from '../../components/ui';
import type { AnalysisContext } from '../../../shared/analysis';
import type { MarketSelection } from '../../../shared/charts';
import { Ict2HierarchyTracker, type HierarchyStatus } from '../../domain/ict2Hierarchy';
import type { EntryEvent, EntryProgress } from '../../domain/entrySequence';
import { useMarketData } from '../chart/useMarketData';
import { ChartErrorNotice } from '../chart/common';
import { useAnalysis } from './useAnalysis';
import { StrategyContext } from './StrategyContext';
import { PriceLevels } from '../../components/PriceLevels';

const labels = {
  ru: { data:'Ожидание свежих H4 / H1 / M15 / M5', direction:'H4 и H1 не согласованы — сигнала нет', ready:'Направление согласовано. Ждём M15 → M5', refresh:'Обновить', details:'Подробности', help:'Направление H4 и H1 — по последнему подтверждённому BOS/CHoCH. M15: PO3 и активная зона в том же направлении. M5: касание → снятие ликвидности → закрытие за структурой. Звук только 3/3 в разрешённой сессии. Статистика одиночного таймфрейма не оценивает эту модель.' },
  kk: { data:'Жаңа H4 / H1 / M15 / M5 деректерін күту', direction:'H4 пен H1 бағыты сәйкес емес — сигнал жоқ', ready:'Бағыт сәйкес. M15 → M5 растауын күту', refresh:'Жаңарту', details:'Толығырақ', help:'H4 пен H1 бағыты — соңғы расталған BOS/CHoCH бойынша. M15: сол бағыттағы PO3 және белсенді аймақ. M5: аймаққа келу → ликвидтілікті алу → құрылымнан өтіп жабылу. Дыбыс тек рұқсат етілген сессияда 3/3 болғанда. Бір таймфрейм статистикасы бұл модельдің нәтижесін көрсетпейді.' },
  en: { data:'Waiting for fresh H4 / H1 / M15 / M5 data', direction:'H4 and H1 disagree or are neutral — no signal', ready:'Bias aligned. Waiting for M15 → M5', refresh:'Refresh', details:'Details', help:'H4 and H1 use the latest confirmed BOS/CHoCH direction. M15 requires PO3 and an active zone in that direction. M5: touch → liquidity sweep → structure close. Sound only at 3/3 during an enabled session. Single-timeframe statistics do not measure this model.' },
};

export function Ict2Monitor({ market, context, onEvents }: { market: MarketSelection; context: AnalysisContext; onEvents: (events: EntryEvent[])=>void }) {
  const { t, i18n } = useTranslation();
  const text = labels[i18n.resolvedLanguage === 'kk' ? 'kk' : i18n.resolvedLanguage === 'en' ? 'en' : 'ru'];
  const [retry,setRetry]=useState(0), [now,setNow]=useState(Date.now()/1000);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()/1000),15000);return()=>window.clearInterval(timer);},[]);
  useEffect(()=>window.desktop.onDesktopEvent(e=>{if(e==='resume')setRetry(v=>v+1);}),[]);
  const h4=useMarketData({...market,timeframe:'H4'},retry), h1=useMarketData({...market,timeframe:'H1'},retry);
  const m15=useMarketData({...market,timeframe:'M15'},retry), m5=useMarketData({...market,timeframe:'M5'},retry);
  useSignalObservation({...market,timeframe:'M5'},m5);
  const strategies=context.strategies.filter(s=>s.config.analyzerId==='ict2').map(s=>({strategyId:s.strategy.id,analyzerId:'ict2'}));
  const higher=(data:typeof h4,timeframe:'H4'|'H1')=>data.closedCandles.length?{selection:{...market,timeframe},candles:data.closedCandles.slice(-500),sessions:context.sessions,strategies:[{strategyId:'ict2-bias',analyzerId:'smc'}]}:null;
  const h4Engine=useAnalysis(higher(h4,'H4')), h1Engine=useAnalysis(higher(h1,'H1'));
  const zoneEngine=useAnalysis(m15.closedCandles.length?{selection:{...market,timeframe:'M15'},candles:m15.closedCandles.slice(-500),sessions:context.sessions,strategies}:null);
  const tracker=useRef(new Ict2HierarchyTracker());
  const callback=useRef(onEvents);callback.current=onEvents;
  const [state,setState]=useState<{status:HierarchyStatus;progress:EntryProgress[]}>({status:'data',progress:[]});
  const live=[h4,h1,m15,m5].every(d=>d.status==='live'&&!d.error)&&![h4Engine,h1Engine,zoneEngine].some(e=>e.error);
  const running=[h4Engine,h1Engine,zoneEngine].some(e=>e.running);
  useEffect(()=>{
    // A worker refresh is not a connection outage. Keep pending causal steps,
    // but never evaluate or notify using the previous snapshot while it runs.
    if(live&&running){setState(old=>({...old,status:'data'}));return;}
    const result=tracker.current.update(h4Engine.result?.strategies[0],h1Engine.result?.strategies[0],zoneEngine.result?.strategies??[],m5.closedCandles,Date.now()/1000,context.sessions,live);
    setState({status:result.status,progress:result.progress});
    if(result.events.length)callback.current(result.events);
  },[h4Engine.result,h1Engine.result,zoneEngine.result,m5.closedCandles,context.sessions,live,running,now]);
  const refresh=()=>{setRetry(v=>v+1);h4Engine.retry();h1Engine.retry();zoneEngine.retry();};
  useEffect(()=>{if(![h4Engine.error,h1Engine.error,zoneEngine.error].some(Boolean))return;const timer=window.setTimeout(refresh,60000);return()=>window.clearTimeout(timer);});
  const bias=(direction?:string)=>direction==='bullish'?'↑ BUY':direction==='bearish'?'↓ SELL':'—';
  return <Card className="p-5 space-y-3" data-testid="ict2-hierarchy">
    <div className="flex justify-between gap-3"><strong>{market.symbol} · ICT 2</strong><Button onClick={refresh}>{text.refresh}</Button></div>
    <p className="text-xs">H4 {bias(h4Engine.result?.strategies[0]?.currentAnalysis?.direction)} · H1 {bias(h1Engine.result?.strategies[0]?.currentAnalysis?.direction)} → M15 → M5</p>
    <p role="status" className="text-xs text-muted">{text[state.status==='zone'?'ready':state.status]}</p>
    <ChartErrorNotice error={h4.error??h1.error??m15.error??m5.error}/>
    {[h4Engine,h1Engine,zoneEngine].some(e=>e.error)&&<p role="alert">{t('analysis.workerError')}</p>}
    {state.progress.map(p=><div key={p.strategyId} className="text-xs" data-ict2-stage={p.stage}>
      <strong>{context.strategies.find(s=>s.strategy.id===p.strategyId)?.strategy.name} · {t(`sequence.${p.stage}`)}</strong>
      {p.zone&&<p>M15 {p.zone.direction.toUpperCase()} · {p.zone.low}–{p.zone.high}</p>}
      {p.stage==='entry'&&<><PriceLevels provider={market.provider} symbol={market.symbol} direction={p.zone?.direction} completedAt={p.completedAt} strategyId={p.strategyId} reference entry={p.entry} stopLoss={p.stopLoss} takeProfit={p.takeProfit}/><p>R:R 1:2</p></>}
    </div>)}
    <details><summary className="text-xs">{text.details}</summary><p className="my-3 text-xs text-muted">{text.help}</p>
      {state.progress.map(p=><p key={p.strategyId} className="text-xs">{p.liquidity!==undefined&&`M5 liquidity: ${p.liquidity}`} {p.structure!==undefined&&` · ${p.structureKind?.toUpperCase()}: ${p.structure}`}</p>)}
      {zoneEngine.result?.strategies.map(r=>r.currentAnalysis&&m15.closedCandles.at(-1)&&<StrategyContext key={r.strategyId} overlays={r.currentAnalysis.overlays} closePrice={m15.closedCandles.at(-1)!.close}/>)}
    </details>
  </Card>;
}

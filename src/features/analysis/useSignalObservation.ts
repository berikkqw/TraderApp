import { useEffect, useRef } from 'react';
import type { MarketSelection, Candle } from '../../../shared/charts';
export function useSignalObservation(market:MarketSelection,data:{status:string;error:unknown;candles:Candle[];closedCandles:Candle[]}){
  const latest=useRef(data);
  useEffect(()=>{latest.current=data;},[data]);
  useEffect(()=>{
    const send=()=>{const current=latest.current;if(current.status!=='live'||current.error||!current.candles.length)return;const bar=current.candles.at(-1)!;void window.desktop.invoke('risk:observe',{provider:market.provider,symbol:market.symbol,timeframe:market.timeframe,price:bar.close,barTime:bar.time,closed:current.closedCandles.slice(-30).map(c=>({time:c.time,close:c.close}))}).catch(()=>{});};
    // Bounded observation cadence, regardless of WebSocket tick frequency.
    const timer=setInterval(send,5000);return()=>clearInterval(timer);
  },[market.provider,market.symbol,market.timeframe]);
}

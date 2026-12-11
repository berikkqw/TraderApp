import type { ComparedTrade, StrategyPerformance } from '../../shared/riskDesk.js';
/** Closed, explicitly linked trades only; no mixing assets/accounts or simulated signals. */
export function strategyPerformance(trades:ComparedTrade[]):StrategyPerformance[] {
  const groups=new Map<string,ComparedTrade[]>();
  for(const trade of trades){const s=trade.signal;const key=JSON.stringify([trade.account,trade.asset,s.provider,s.event.strategyId,s.event.analyzerId,s.timeframe,s.confirmation]);groups.set(key,[...(groups.get(key)??[]),trade]);}
  return [...groups.values()].map(rows=>{
    rows.sort((a,b)=>a.closedAt.localeCompare(b.closedAt)||a.id.localeCompare(b.id));
    const first=rows[0],s=first.signal;let equity=0,peak=0,dd=0;
    for(const r of rows){equity+=r.net;peak=Math.max(peak,equity);dd=Math.max(dd,peak-equity);}
    return {account:first.account,accountName:first.accountName,asset:first.asset,provider:s.provider,strategyId:s.event.strategyId,analyzer:s.event.analyzerId,timeframe:s.timeframe,confirmation:s.confirmation,count:rows.length,wins:rows.filter(r=>r.net>0).length,net:equity,average:equity/rows.length,maxDrawdown:dd};
  });
}

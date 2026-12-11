import type { ArchivedSignal } from '../../shared/signalArchive.js';
import type { SignalObservation, Validity } from '../../shared/riskDesk.js';
import { timeframeSeconds, type ChartTimeframe } from '../../shared/charts.js';
/** Terminal conditions never reactivate. Stale data is not evidence of a broken zone. */
export function signalValidity(signal:ArchivedSignal,previous:Validity,observation:SignalObservation|null,now:number):Validity {
  if(['late','invalid','expired','target'].includes(previous))return previous;
  const e=signal.event,step=timeframeSeconds[signal.confirmation];
  if(now/1000>e.time+step*3)return 'expired';
  if(!observation||now/1000>observation.barTime+timeframeSeconds[observation.timeframe as ChartTimeframe]*2+120)return 'stale';
  if(!e.zone||!e.entry||!e.stopLoss||!e.takeProfit)return 'invalid';
  const buy=e.zone.direction==='buy';
  if(buy?observation.price<=e.stopLoss:observation.price>=e.stopLoss)return 'invalid';
  if(observation.closed.some(c=>c.time>=e.time&&(buy?c.close<e.zone!.low:c.close>e.zone!.high)))return 'invalid';
  if(buy?observation.price>=e.takeProfit:observation.price<=e.takeProfit)return 'target';
  if(Math.abs(observation.price-e.entry)>Math.abs(e.entry-e.stopLoss)*.5)return 'late';
  return 'active';
}

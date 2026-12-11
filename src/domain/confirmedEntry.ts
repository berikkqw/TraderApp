import type { EntryEvent } from './entrySequence.js';

/** Shared by renderer sound and native notifications. A stage label alone is
 * insufficient evidence: require ordered completed steps and valid barriers. */
export function isConfirmedEntry(event:EntryEvent):boolean {
  if(event.stage!=='entry'||!event.zone)return false;
  const {touchedAt,sweptAt,completedAt,entry,stopLoss,takeProfit,liquidity,structure}=event;
  if(![touchedAt,sweptAt,completedAt,entry,stopLoss,takeProfit,liquidity,structure,event.time,event.zone.knownAt].every(v=>typeof v==='number'&&Number.isFinite(v)))return false;
  if(!(event.zone.knownAt<=touchedAt!&&touchedAt!<sweptAt!&&sweptAt!<completedAt!&&completedAt!<event.time))return false;
  if(Math.min(entry!,stopLoss!,takeProfit!,liquidity!,structure!)<=0)return false;
  return event.zone.direction==='buy'?stopLoss!<liquidity!&&stopLoss!<entry!&&entry!>structure!&&takeProfit!>entry!
    :stopLoss!>liquidity!&&stopLoss!>entry!&&entry!<structure!&&takeProfit!<entry!;
}

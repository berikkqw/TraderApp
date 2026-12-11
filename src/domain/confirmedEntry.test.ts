import { describe,it,expect } from 'vitest';
import { isConfirmedEntry } from './confirmedEntry';
import type { EntryEvent } from './entrySequence';
const event:EntryEvent={id:'x',strategyId:'s',analyzerId:'ict',stage:'entry',time:1240,touchedAt:1000,sweptAt:1060,completedAt:1180,liquidity:95,structure:108,entry:110,stopLoss:94,takeProfit:142,zone:{id:'z',low:96,high:100,direction:'buy',knownAt:900}};
describe('one shared completion gate for audio and desktop alerts',()=>{
  it('accepts only ordered completed entry evidence',()=>expect(isConfirmedEntry(event)).toBe(true));
  it.each([{stage:'zone'},{stage:'sweep'},{sweptAt:undefined},{completedAt:1060},{entry:107},{stopLoss:96},{takeProfit:100},{time:1180},{liquidity:NaN}])('blocks incomplete or invalid evidence %j',patch=>expect(isConfirmedEntry({...event,...patch} as EntryEvent)).toBe(false));
  it('accepts a mirrored sell sequence',()=>expect(isConfirmedEntry({...event,zone:{...event.zone!,direction:'sell'},liquidity:105,structure:92,entry:90,stopLoss:106,takeProfit:58})).toBe(true));
});

import type Database from 'better-sqlite3';
import {beforeEach,afterEach,describe,it,expect} from 'vitest';
import {openDatabase} from './db.js';
import {saveSignalEvents,listSignalArchive} from './signal-archive.js';
import type {SignalArchiveInput} from '../shared/signalArchive.js';
let db:Database.Database;const now=Date.parse('2026-10-22T10:00:00Z');
function input(id='x',time=Date.parse('2026-10-21T19:01:00Z')/1000):SignalArchiveInput {return {provider:'binance',symbol:'BTCUSDT',timeframe:'M15',confirmation:'M1',events:[{id,time,strategyId:'strategy',analyzerId:'ict',stage:'entry',zone:{id:'zone',low:100,high:110,direction:'buy',knownAt:time-1000},entry:110,stopLoss:100,takeProfit:130}]};}
beforeEach(()=>{db=openDatabase(':memory:');});afterEach(()=>db.close());
describe('persistent daily signal archive',()=>{
  it('deduplicates retries, includes market/timeframe in identity, survives new reader',()=>{
    expect(saveSignalEvents(db,input(),now)).toBe(1);expect(saveSignalEvents(db,input(),now)).toBe(0);
    expect(saveSignalEvents(db,{...input(),symbol:'ETHUSDT'},now)).toBe(1);
    const result=listSignalArchive(db,{from:'2026-10-22',to:'2026-10-22',page:1});expect(result.total).toBe(2);expect(result.days[0]).toMatchObject({date:'2026-10-22',entry:2,buy:2,sell:0,zone:0});
  });
  it('uses configured UTC offset at midnight, keeps stages distinct from entry counts',()=>{
    const v=input('before',Date.parse('2026-10-21T18:59:00Z')/1000);v.events[0].stage='zone';saveSignalEvents(db,v,now);saveSignalEvents(db,input('after'),now);
    const result=listSignalArchive(db,{from:'2026-10-21',to:'2026-10-22',page:1});expect(result.days).toHaveLength(2);expect(result.days[1]).toMatchObject({zone:1,entry:0,buy:0});
  });
  it('validates the entire batch before writing',()=>{
    const v=input();v.events.push({...v.events[0],id:'bad',entry:NaN});expect(()=>saveSignalEvents(db,v,now)).toThrow('INVALID_REQUEST');expect(db.prepare('SELECT count(*) AS n FROM signal_archive').get()).toEqual({n:0});
  });
  it('paginates deterministically and computes totals over the full filtered range',()=>{
    for(let i=0;i<53;i++)saveSignalEvents(db,input('event'+i),now);
    const a=listSignalArchive(db,{from:'2026-10-22',to:'2026-10-22',page:1}),b=listSignalArchive(db,{from:'2026-10-22',to:'2026-10-22',page:2});
    expect(a.rows).toHaveLength(50);expect(b.rows).toHaveLength(3);expect(b.total).toBe(53);expect(new Set([...a.rows,...b.rows].map(r=>r.id)).size).toBe(53);
  });
  it.each([{from:'2026-02-30',to:'2026-03-01',page:1},{from:'2026-10-22',to:'2026-10-21',page:1},{from:'2026-10-21',to:'2026-10-22',page:0}])('rejects malformed filters %j',query=>expect(()=>listSignalArchive(db,query)).toThrow());
});

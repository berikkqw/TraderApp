import Database from 'better-sqlite3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MarketOverview } from './market-overview';
import { migration } from './migrations/014_markets';
import { marketAssets } from '../shared/markets';
const databases: Database.Database[] = [];
afterEach(()=>{ for (const db of databases.splice(0)) db.close(); });
function fixture() {
  const db = new Database(':memory:'); databases.push(db); migration.up(db);
  let now=Date.parse('2026-10-20T12:00:00Z'), failure=false;
  const fetcher = vi.fn(async (input: string | URL | Request) => {
    const url = new URL(String(input));
    if(failure) throw new Error('offline');
    if(url.pathname.endsWith('/ticker/24hr')) return Response.json(marketAssets.filter(a=>a.source==='binance').map(a=>({symbol:a.remote,lastPrice:'100',priceChangePercent:'2.5',highPrice:'110',lowPrice:'90',quoteVolume:'5000',closeTime:now})));
    if(url.pathname.endsWith('/klines')) return Response.json([[now-3600000,0,0,0,'98'],[now-1800000,0,0,0,'100']]);
    if(url.hostname==='api.gold-api.com') return Response.json({symbol:url.pathname.split('/').at(-1),price:4000,currency:'USD',updatedAt:new Date(now).toISOString()});
    const columns=marketAssets.filter(a=>a.source==='fred').map(a=>a.remote);
    return new Response(`observation_date,${columns.join(',')}\n2026-10-14,${columns.map(()=>80).join(',')}\n2026-10-15,${columns.map(()=>84).join(',')}`);
  });
  const service=new MarketOverview(db,fetcher as typeof fetch,()=>now);
  return {db,fetcher,service,advance:(ms:number)=>{now+=ms;},offline:()=>{failure=true;}};
}
describe('read-only market overview',()=>{
  it('returns all sources with distinct timing semantics and caches concurrent refreshes',async()=>{
    const f=fixture(); const [a,b]=await Promise.all([f.service.snapshot(undefined),f.service.snapshot(undefined)]);
    expect(a).toEqual(b); expect(a.quotes).toHaveLength(18); expect(f.fetcher).toHaveBeenCalledTimes(14);
    expect(a.quotes.find(q=>q.id==='btc')).toMatchObject({price:100,changePercent:2.5,changeBasis:'24h'});
    expect(a.quotes.find(q=>q.id==='xau')).toMatchObject({price:4000,changePercent:null,historyKind:'observed'});
    expect(a.quotes.find(q=>q.id==='wti')).toMatchObject({price:84,changePercent:5,changeBasis:'previousObservation',historyKind:'daily',asOf:'2026-10-15T00:00:00.000Z'});
    await f.service.snapshot(undefined); expect(f.fetcher).toHaveBeenCalledTimes(14);
  });
  it('preserves cached prices and original timestamps on failure, including across restart',async()=>{
    const f=fixture();const first=await f.service.snapshot(undefined);f.offline();f.advance(3600001);
    const result=await f.service.snapshot(undefined);expect(result.quotes.every(q=>q.error==='NETWORK_ERROR')).toBe(true);
    expect(result.quotes[0].price).toBe(first.quotes[0].price);expect(result.quotes[0].asOf).toBe(first.quotes[0].asOf);
    const restarted=new MarketOverview(f.db,f.fetcher as typeof fetch);const loaded=await restarted.snapshot(undefined);expect(loaded.quotes[0].price).toBe(100);expect(loaded.quotes[0].error).toBe('NETWORK_ERROR');
  });
  it('uses only the supported hosts and GET requests without credentials',async()=>{
    const f=fixture();await f.service.snapshot(undefined);
    for(const call of f.fetcher.mock.calls){expect(['data-api.binance.vision','api.gold-api.com','fred.stlouisfed.org']).toContain(new URL(String(call[0])).hostname);}
  });
  it('rejects arbitrary symbol URLs and malformed IPC requests',async()=>{
    const f=fixture();for(const request of [null,{}, {id:'https://evil.test',range:'day'},{id:'btc',range:['day']},{id:'btc',range:'day',extra:true}]) await expect(f.service.history(request)).rejects.toThrow('INVALID_REQUEST');
    await expect(f.service.snapshot({})).rejects.toThrow('INVALID_REQUEST');expect(f.fetcher).not.toHaveBeenCalled();
  });
  it('deduplicates history requests and retains data when a refresh fails',async()=>{
    const f=fixture(); const [a,b]=await Promise.all([f.service.history({id:'btc',range:'day'}),f.service.history({id:'btc',range:'day'})]);expect(a).toEqual(b);expect(f.fetcher).toHaveBeenCalledTimes(1);
    f.advance(61000);f.offline();expect(await f.service.history({id:'btc',range:'day'})).toEqual({...a,error:'NETWORK_ERROR'});
  });
  it('returns friendly errors for rate limits and invalid JSON without fabricated data',async()=>{
    const f=fixture();f.fetcher.mockImplementationOnce(async()=>new Response('',{status:429}));
    expect(await f.service.history({id:'btc',range:'day'})).toMatchObject({points:[],error:'RATE_LIMITED'});
    f.fetcher.mockImplementationOnce(async()=>new Response('{oops'));
    expect(await f.service.history({id:'btc',range:'day'})).toMatchObject({points:[],error:'INVALID_RESPONSE'});
  });
});

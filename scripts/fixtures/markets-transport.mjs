// Synthetic deterministic prices for desktop QA only. Never imported by the app.
export function installMarketsTransport() {
  globalThis.__marketSmoke = { offline: false };
  globalThis.fetch = async input => {
    if (globalThis.__marketSmoke.offline) throw new Error('offline');
    const url = new URL(String(input)), now = Date.now();
    if (url.pathname.endsWith('/ticker/24hr')) return Response.json(JSON.parse(url.searchParams.get('symbols')).map((symbol,index)=>({symbol,lastPrice:String([67420,3245,605,148,0.55,0.35,0.12,26][index]),priceChangePercent:String(index%3===0?-1.25:2.68),highPrice:'68000',lowPrice:'65000',quoteVolume:'23500000',closeTime:now})));
    if (url.pathname.endsWith('/klines')) return Response.json(Array.from({length:Number(url.searchParams.get('limit'))},(_,index)=>{const count=Number(url.searchParams.get('limit')); return [now-(count-index)*300000,0,0,0,String(66000+index*8+Math.sin(index/5)*500)];}));
    if (url.hostname==='api.gold-api.com') return Response.json({symbol:url.pathname.split('/').at(-1),price:4125.4,currency:'USD',updatedAt:new Date(now).toISOString()});
    if (url.hostname==='fred.stlouisfed.org') { const columns=url.searchParams.get('id').split(','); return new Response(`observation_date,${columns.join(',')}\n`+Array.from({length:28},(_,index)=>`${new Date(now-(30-index)*86400000).toISOString().slice(0,10)},${columns.map((_,i)=>(i<3?70+index/4+Math.sin(index):1.15+index/100).toFixed(4)).join(',')}`).join('\n')); }
    throw new Error('Unexpected QA request');
  };
}

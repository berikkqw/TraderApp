import { describe, expect, it, vi } from 'vitest';
import { ReadOnlyExchangeClient } from './exchange-client';
import { exchangeConnectInput } from './exchange-service';
import type { ExchangeConnectRequest } from '../shared/exchanges';

const now=Date.UTC(2026,9,23);
const input:ExchangeConnectRequest={provider:'binance',region:'global',apiKey:'readonly-key',apiSecret:'secret-test',name:'Binance',symbols:['BTCUSDT'],categories:['spot','linear'],historyDays:1};
function mock() {
  return vi.fn<typeof fetch>(async (target,options)=>{
    const url=new URL(String(target));expect(options?.method).toBe('GET');
    const data:Record<string,unknown>={
      '/sapi/v1/account/apiRestrictions':{enableReading:true,enableWithdrawals:false,enableSpotAndMarginTrading:false,enableFutures:false},
      '/api/v3/account':{uid:1,balances:[{asset:'BTC',free:'1',locked:'0'}]},
      '/api/v3/myTrades':[],
      '/fapi/v3/account':{assets:[{asset:'USDT',walletBalance:'100',availableBalance:'80',marginBalance:'105'}]},
      '/fapi/v3/positionRisk':[{symbol:'BTCUSDT',positionSide:'SHORT',positionAmt:'-0.01',entryPrice:'60000',markPrice:'59500',unRealizedProfit:'5',marginAsset:'USDT'}],
      '/fapi/v1/openOrders':[],
      '/fapi/v1/openAlgoOrders':[{symbol:'BTCUSDT',side:'BUY',positionSide:'SHORT',orderType:'STOP_MARKET',triggerPrice:'61000',quantity:'0.01',algoStatus:'NEW'}],
      '/fapi/v1/income':[{tranId:'9007199254740993',incomeType:'FUNDING_FEE',asset:'USDT',income:'-0.02',symbol:'BTCUSDT',time:now-1000},{tranId:'9007199254740993',incomeType:'COMMISSION',asset:'USDT',income:'-0.1',symbol:'BTCUSDT',time:now-1000}],
      '/fapi/v1/userTrades':[{id:1,orderId:2,symbol:'BTCUSDT',side:'SELL',price:'60000',qty:'0.01',quoteQty:'600',commission:'0.1',commissionAsset:'USDT',realizedPnl:'3',time:now-1000}],
    };
    expect(data).toHaveProperty(url.pathname);
    if(url.pathname.startsWith('/fapi/'))expect(url.origin).toBe('https://fapi.binance.com');
    return new Response(JSON.stringify(data[url.pathname]));
  });
}
describe('Binance Spot and USD-M read-only',()=>{
  it('reads both order stores and attaches a hedge stop without any write request',async()=>{
    const fetcher=mock();const result=await new ReadOnlyExchangeClient(fetcher,()=>now).snapshot(input,now-86400000,now);
    expect(result.positions?.[0]).toMatchObject({stopCoverage:'full',stopLoss:'61000'});expect(fetcher.mock.calls.filter(([url])=>/openOrders|openAlgoOrders/.test(String(url)))).toHaveLength(2);expect(fetcher.mock.calls.every(([,options])=>options?.method==='GET')).toBe(true);
  });
  it('keeps balances visible but labels stop protection unknown if either order store fails',async()=>{
    const base=mock(),fetcher=vi.fn<typeof fetch>(async(url,options)=>String(url).includes('openAlgoOrders')?new Response('{"code":-2015}',{status:400}):base(url,options));
    const result=await new ReadOnlyExchangeClient(fetcher,()=>now).snapshot(input,now-86400000,now);expect(result.positions?.[0]).toMatchObject({stopCoverage:'unknown',stopLoss:null});expect(result.futures?.balances[0].walletBalance).toBe('100');
  });
  it('preserves Spot and maps futures balances, hedge shorts, realized P&L and separate income types',async()=>{
    const result=await new ReadOnlyExchangeClient(mock(),()=>now).snapshot(input,now-86400000,now);
    expect(result.balances[0].asset).toBe('BTC');
    expect(result.futures?.balances[0]).toMatchObject({walletBalance:'100',equity:'105'});
    expect(result.positions?.[0]).toMatchObject({side:'sell',quantity:'0.01',positionIndex:2,unrealizedPnl:'5',pnlAsset:'USDT'});
    expect(result.futures?.income).toHaveLength(2);
    expect(result.executions[0]).toMatchObject({category:'linear',realizedPnl:'3',fee:'0.1'});
    expect(result.warnings).not.toContain('BINANCE_SPOT_ONLY');
  });
  it('does not request futures for existing Spot-only connections',async()=>{
    const fetcher=mock();await new ReadOnlyExchangeClient(fetcher,()=>now).snapshot({...input,categories:['spot']},now-1000,now);
    expect(fetcher.mock.calls.every(([url])=>!String(url).includes('fapi'))).toBe(true);
  });
  it('accepts Spot + USD-M but rejects Binance inverse contracts',()=>{
    expect(exchangeConnectInput(input).categories).toEqual(['spot','linear']);
    expect(()=>exchangeConnectInput({...input,categories:['inverse']})).toThrow('VALIDATION_ERROR');
  });
  it('propagates futures authorization failures instead of inventing a zero balance',async()=>{
    const base=mock();const fetcher=vi.fn<typeof fetch>(async (url,options)=>String(url).includes('/fapi/')?new Response('{"code":-2015}',{status:400}):base(url,options));
    await expect(new ReadOnlyExchangeClient(fetcher,()=>now).snapshot(input,now-1000,now)).rejects.toThrow('EXCHANGE_FUTURES_AUTH');
  });
  it('distinguishes a Futures HTTP 401 from working Spot credentials',async()=>{
    const base=mock();const fetcher=vi.fn<typeof fetch>(async(url,options)=>String(url).includes('/fapi/')?new Response('{"code":-2015}',{status:401}):base(url,options));
    const client=new ReadOnlyExchangeClient(fetcher,()=>now);
    await expect(client.test(input,['spot'])).resolves.toMatchObject({readOnly:true});
    await expect(client.test(input,['spot','linear'])).rejects.toThrow('EXCHANGE_FUTURES_AUTH');
  });
  it('checks USD-M balances and positions before reporting verification, without importing history',async()=>{
    const fetcher=mock();
    await expect(new ReadOnlyExchangeClient(fetcher,()=>now).test(input,['spot','linear'])).resolves.toMatchObject({futuresVerified:true});
    const paths=fetcher.mock.calls.map(([url])=>new URL(String(url)).pathname);
    expect(paths).toContain('/fapi/v3/account');expect(paths).toContain('/fapi/v3/positionRisk');
    expect(paths.some(p=>/income|userTrades|myTrades/.test(p))).toBe(false);
  });
  it('does not claim Futures access when position access is rejected',async()=>{
    const base=mock();const fetcher=vi.fn<typeof fetch>(async(url,options)=>String(url).includes('/fapi/v3/positionRisk')?new Response('{"code":-2015}',{status:400}):base(url,options));
    await expect(new ReadOnlyExchangeClient(fetcher,()=>now).test(input,['linear'])).rejects.toThrow('EXCHANGE_FUTURES_AUTH');
  });
});

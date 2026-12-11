import { describe, expect, it } from 'vitest';
import { attachBinanceStops, positionRisk } from './positionProtection';
import { signalValidity } from './signalValidity';
import { strategyPerformance } from './riskPerformance';
import type { ExchangePosition } from '../../shared/exchanges';
import type { ArchivedSignal } from '../../shared/signalArchive';
import type { ComparedTrade, SignalObservation } from '../../shared/riskDesk';
const p:ExchangePosition={symbol:'BTCUSDT',category:'linear',positionIndex:0,side:'buy',quantity:'0.3',entryPrice:'100',markPrice:'110',unrealizedPnl:'3',pnlAsset:'USDT',stopLoss:null,takeProfit:null};
const order={symbol:'BTCUSDT',side:'SELL',positionSide:'BOTH',orderType:'STOP_MARKET',triggerPrice:'90',quantity:'0.3',reduceOnly:true};
const time=1800000000;
const signal:ArchivedSignal={id:'s',provider:'binance',symbol:'BTCUSDT',timeframe:'M15',confirmation:'M1',recordedAt:new Date(time*1000).toISOString(),event:{id:'e',strategyId:'ict',analyzerId:'ict',stage:'entry',time,zone:{id:'z',low:95,high:100,direction:'buy',knownAt:time-300},entry:110,stopLoss:90,takeProfit:150}};
const observation:SignalObservation={provider:'binance',symbol:'BTCUSDT',timeframe:'M1',price:111,barTime:time,closed:[]};
describe('position protection',()=>{
 it('recognizes full reduce-only stops and reserves fees and slippage',()=>{const [covered]=attachBinanceStops([p],[order],true);expect(covered.stopCoverage).toBe('full');const risk=positionRisk(covered,.05,.05);expect(risk.loss).toBeCloseTo(3.04499175);expect(risk.fromMark).toBeGreaterThan(risk.loss!);});
 it.each([{quantity:'0.2'},{orderType:'STOP'},{triggerPrice:'120'}])('does not overstate partial or unusable protection %j',patch=>expect(attachBinanceStops([p],[{...order,...patch}],true)[0].stopCoverage).toBe('partial'));
 it.each([{side:'BUY'},{positionSide:'SHORT'},{reduceOnly:false},{algoStatus:'CANCELED'}])('ignores unrelated/unsafe exit %j',patch=>expect(attachBinanceStops([p],[{...order,...patch}],true)[0].stopCoverage).toBe('none'));
 it('recognizes close-all and hedge stops, but does not combine uncertain partial orders',()=>{expect(attachBinanceStops([p],[{...order,quantity:'0',closePosition:true}],true)[0].stopCoverage).toBe('full');expect(attachBinanceStops([{...p,positionIndex:1}],[{...order,positionSide:'LONG',reduceOnly:false}],true)[0].stopCoverage).toBe('full');expect(attachBinanceStops([p],[{...order,quantity:'.15'},{...order,quantity:'.15'}],true)[0].stopCoverage).toBe('partial');});
 it('uses exact decimal coverage after partial fills',()=>expect(attachBinanceStops([p],[{...order,quantity:'0.4',executedQty:'0.1'}],true)[0].stopCoverage).toBe('full'));
 it('reports missing order data as unknown, not zero risk',()=>{const [unknown]=attachBinanceStops([p],[order],false);expect(positionRisk(unknown,.05,.05).loss).toBeNull();expect(unknown.stopCoverage).toBe('unknown');});
 it('calculates short risk and chooses the closest valid stop',()=>{const [short]=attachBinanceStops([{...p,side:'sell',entryPrice:'110',markPrice:'100'}],[{...order,side:'BUY',triggerPrice:'120'},{...order,side:'BUY',triggerPrice:'115'}],true);expect(short.stopLoss).toBe('115');expect(positionRisk(short,0,0).loss).toBe(1.5);});
});
describe('signal entry validity',()=>{
 it('keeps fresh entries active and marks movement beyond half an R late',()=>{expect(signalValidity(signal,'active',observation,time*1000)).toBe('active');expect(signalValidity(signal,'active',{...observation,price:120.01},time*1000)).toBe('late');});
 it('invalidates a stopped or closed-through-zone signal',()=>{expect(signalValidity(signal,'active',{...observation,price:90},time*1000)).toBe('invalid');expect(signalValidity(signal,'active',{...observation,closed:[{time,close:94}]},time*1000)).toBe('invalid');});
 it('distinguishes target, expiry, and missing data without treating them as trade results',()=>{expect(signalValidity(signal,'active',{...observation,price:150},time*1000)).toBe('target');expect(signalValidity(signal,'active',observation,(time+181)*1000)).toBe('expired');expect(signalValidity(signal,'active',null,time*1000)).toBe('stale');expect(signalValidity(signal,'active',{...observation,barTime:time-300},time*1000)).toBe('stale');});
 it('does not revive a terminal signal or use old closed candles',()=>{expect(signalValidity(signal,'late',observation,time*1000)).toBe('late');expect(signalValidity(signal,'active',{...observation,closed:[{time:time-60,close:80}]},time*1000)).toBe('active');});
 it('mirrors stop and target conditions for shorts',()=>{const short={...signal,event:{...signal.event,zone:{...signal.event.zone!,direction:'sell' as const},entry:100,stopLoss:120,takeProfit:60}};expect(signalValidity(short,'active',{...observation,price:120},time*1000)).toBe('invalid');expect(signalValidity(short,'active',{...observation,price:60},time*1000)).toBe('target');});
});
it('computes chronological net expectancy/drawdown without mixing accounts, assets or timeframes',()=>{
 const base:ComparedTrade={id:'1',account:'a',accountName:'A',asset:'USDT',signal,entry:110,exit:120,quantity:1,gross:11,fees:1,funding:0,net:10,openedAt:'2026-10-20',closedAt:'2026-10-21',source:'exchange'};
 const results=strategyPerformance([{...base,id:'3',net:-4,closedAt:'2026-10-23'},base,{...base,id:'2',net:-3,closedAt:'2026-10-22'},{...base,account:'b'},{...base,asset:'USD'},{...base,signal:{...signal,confirmation:'M5'}},{...base,signal:{...signal,event:{...signal.event,strategyId:'ict-custom'}}}]);
 expect(results).toHaveLength(5);expect(results[0]).toMatchObject({count:3,wins:1,net:3,average:1,maxDrawdown:7});
});

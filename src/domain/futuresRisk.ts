import { absolute, add, compare, decimal, divide, fraction, multiply, numeric, positive, subtract } from './decimalFractions';

export interface FuturesRiskInput {
  deposit:string; riskPercent:string; leverage:string; available:string;
  entry:string; stopLoss:string; takeProfit:string; direction:'buy'|'sell';
  entryFee:string; exitFee:string; slippage:string; funding:string;
  quantityStep:string; minQuantity:string; minNotional:string;
}
export type FuturesRiskError = 'INPUT'|'LEVELS'|'MINIMUM'|'RANGE';
export type FuturesRiskResult = {ok:false;error:FuturesRiskError} | {ok:true;value:{
  quantity:number; notional:number; margin:number; budget:number; loss:number; profit:number;
  stopFees:number; targetFees:number; fundingCost:number; rr:number; marginLimited:boolean; filtersKnown:boolean; stopBeyondMargin:boolean;
}};

/** Linear USDT contracts only. Exact decimal fractions, always round quantity down.
 * Stop/target execution includes adverse exit slippage; funding is a cost reserve.
 * Available margin is independent of account equity. No exchange order is placed. */
export function calculateFuturesRisk(i:FuturesRiskInput):FuturesRiskResult {
  try {
    const d=decimal(i.deposit),r=decimal(i.riskPercent),l=decimal(i.leverage),e=decimal(i.entry),sl=decimal(i.stopLoss),tp=decimal(i.takeProfit);
    const available=decimal(i.available.trim() || i.deposit);
    const ef=decimal(i.entryFee),xf=decimal(i.exitFee),slip=decimal(i.slippage),fund=decimal(i.funding);
    const step=decimal(i.quantityStep.trim() || '0.00000001'),minQ=decimal(i.minQuantity.trim() || '0'),minN=decimal(i.minNotional.trim() || '0');
    const costs=[ef,xf,slip,fund];
    if(!positive(d)||!positive(r)||compare(r,fraction(100n))>0||!positive(l)||l.denominator!==1n||compare(l,fraction(125n))>0
      ||!positive(available)||!positive(e)||!positive(sl)||!positive(tp)||!positive(step)
      ||!minQ||minQ.numerator<0n||!minN||minN.numerator<0n
      ||costs.some(v=>!v||v.numerator<0n||compare(v,fraction(100n))>=0)
      ||!ef||!xf||!slip||!fund||!['buy','sell'].includes(i.direction))return {ok:false,error:'INPUT'};
    const long=i.direction==='buy';
    if(long?(compare(sl,e)>=0||compare(tp,e)<=0):(compare(sl,e)<=0||compare(tp,e)>=0))return {ok:false,error:'LEVELS'};
    const percent=(v:NonNullable<ReturnType<typeof decimal>>)=>divide(v,fraction(100n));
    const exitSlip=multiply(e,percent(slip));
    const stopFill=long?subtract(sl,exitSlip):add(sl,exitSlip);
    const targetFill=long?subtract(tp,exitSlip):add(tp,exitSlip);
    if(!positive(stopFill)||!positive(targetFill))return {ok:false,error:'LEVELS'};
    const feeIn=multiply(e,percent(ef));
    const stopFees=add(feeIn,multiply(stopFill,percent(xf)));
    const targetFees=add(feeIn,multiply(targetFill,percent(xf)));
    const funding=multiply(e,percent(fund));
    const unitLoss=add(add(absolute(subtract(e,stopFill)),stopFees),funding);
    const unitProfit=subtract(subtract(long?subtract(targetFill,e):subtract(e,targetFill),targetFees),funding);
    const budget=multiply(d,percent(r));
    const riskQty=divide(budget,unitLoss);
    const free=compare(available,d)>0?d:available;
    const affordable=divide(free,add(add(divide(e,l),feeIn),funding));
    const marginLimited=compare(affordable,riskQty)<0;
    const raw=marginLimited?affordable:riskQty;
    const steps=divide(raw,step);
    const qty=multiply(fraction(steps.numerator/steps.denominator),step);
    const notional=multiply(qty,e);
    if(!positive(qty)||compare(qty,minQ)<0||compare(notional,minN)<0)return {ok:false,error:'MINIMUM'};
    const quantity=numeric(qty),represented=decimal(quantity);
    if(!represented||compare(qty,represented)!==0)return {ok:false,error:'RANGE'};
    const loss=multiply(qty,unitLoss),profit=multiply(qty,unitProfit);
    return {ok:true,value:{quantity,notional:numeric(notional),margin:numeric(divide(notional,l)),budget:numeric(budget),
      loss:numeric(loss),profit:numeric(profit),stopFees:numeric(multiply(qty,stopFees)),targetFees:numeric(multiply(qty,targetFees)),
      fundingCost:numeric(multiply(qty,funding)),rr:numeric(divide(profit,loss)),marginLimited,stopBeyondMargin:compare(loss,divide(notional,l))>=0,
      filtersKnown:!!i.quantityStep.trim()&&!!i.minQuantity.trim()&&!!i.minNotional.trim()}};
  }catch{return {ok:false,error:'RANGE'};}
}

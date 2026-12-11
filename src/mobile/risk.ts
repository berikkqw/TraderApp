export interface RiskInput { balance:number; risk:number; entry:number; stop:number; target:number; leverage:number; fee:number; slippage:number; side:'buy'|'sell' }
export function calculateRisk(p:RiskInput) {
  if (!Object.values(p).filter(v=>typeof v==='number').every(Number.isFinite) || Math.min(p.balance,p.risk,p.entry,p.stop,p.target,p.leverage)<=0 || p.risk>100 || p.leverage>125 || p.fee<0 || p.fee>5 || p.slippage<0 || p.slippage>5) return null;
  if (!(p.side==='buy'?p.stop<p.entry&&p.target>p.entry:p.target<p.entry&&p.entry<p.stop)) return null;
  const fee=p.fee/100, slip=p.slippage/100;
  const loss=Math.abs(p.entry-p.stop)+(p.entry+p.stop)*(fee+slip);
  const gain=Math.abs(p.target-p.entry)-(p.entry+p.target)*(fee+slip);
  const budget=p.balance*p.risk/100;
  // Include estimated entry costs in the available balance cap.
  const quantity=Math.min(budget/loss,p.balance/(p.entry/p.leverage+p.entry*(fee+slip)));
  return {quantity, margin:quantity*p.entry/p.leverage, notional:quantity*p.entry, loss:quantity*loss, profit:quantity*gain, rr:gain/loss};
}

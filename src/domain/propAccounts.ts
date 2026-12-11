import type { PropCash, PropCycle, PropMetrics, PropRules, PropTrade } from '../../shared/propAccounts.js';

export const defaultPropRules: PropRules = {
  company: '', phase: '', initialCapitalMinor: 500000, payoutDays: 14, traderSharePercent: 80,
  dailyLossPercent: 5, maxLossPercent: 10, drawdownMode: 'static', dailyBasis: 'initial',
  profitTargetPercent: 0, maxRiskPercent: 1, minTradingDays: 0, utcOffsetMinutes: 300, resetHour: 0, notes: '',
};
export function validatePropRules(value: unknown): PropRules {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('VALIDATION_ERROR');
  const r = value as PropRules;
  if (Object.keys(r).length !== Object.keys(defaultPropRules).length || Object.keys(defaultPropRules).some(k => !Object.hasOwn(r,k))) throw new Error('VALIDATION_ERROR');
  for (const k of ['company','phase','notes'] as const) if (typeof r[k] !== 'string' || r[k].includes('\0') || r[k].length > (k === 'notes' ? 5000 : 120)) throw new Error('VALIDATION_ERROR');
  if (!r.company.trim() || !Number.isSafeInteger(r.initialCapitalMinor) || r.initialCapitalMinor <= 0 || r.initialCapitalMinor > 1e12) throw new Error('VALIDATION_ERROR');
  for (const k of ['traderSharePercent','dailyLossPercent','maxLossPercent','profitTargetPercent','maxRiskPercent'] as const) {
    if (!Number.isFinite(r[k]) || r[k] < 0 || r[k] > 100 || (['dailyLossPercent','maxLossPercent','maxRiskPercent'].includes(k) && r[k] === 0)) throw new Error('VALIDATION_ERROR');
  }
  if (!['static','trailing'].includes(r.drawdownMode) || !['initial','dayStart'].includes(r.dailyBasis)) throw new Error('VALIDATION_ERROR');
  for (const [v,min,max] of [[r.payoutDays,1,365],[r.minTradingDays,0,365],[r.utcOffsetMinutes,-720,840],[r.resetHour,0,23]]) if (!Number.isInteger(v) || v < min || v > max) throw new Error('VALIDATION_ERROR');
  return { ...r, company: r.company.trim() };
}
export function propDay(at: string, rules: PropRules): string {
  return new Date(Date.parse(at) + (rules.utcOffsetMinutes - rules.resetHour * 60) * 60000).toISOString().slice(0,10);
}
/** Cash flows never count as trading profit. Trailing floor uses recorded closing balances;
 * only current manual floating P&L is known, not historical intraday equity extrema. */
export function propMetrics(r: PropRules, cycle: Pick<PropCycle,'startedAt'|'openingBalanceMinor'>, trades: PropTrade[], cash: PropCash[], now: string): PropMetrics {
  const start = Date.parse(cycle.startedAt), end = Date.parse(now), today = propDay(now,r);
  const closed = trades.filter(t => t.status === 'closed' && t.closedAt && Date.parse(t.closedAt) >= start && Date.parse(t.closedAt) <= end);
  const flows = cash.filter(c => Date.parse(c.at) >= start && Date.parse(c.at) <= end);
  const events = [...closed.map(t => ({ at:t.closedAt!,amount:t.pnlMinor, cash:false })),...flows.map(c=>({at:c.at,amount:c.amountMinor,cash:true}))].sort((a,b)=>a.at.localeCompare(b.at));
  let balance = cycle.openingBalanceMinor, peak = balance, dailyStart = balance, dayPnl = 0, cyclePnl = 0;
  let historicalBreach = false;
  let eventDay = propDay(cycle.startedAt,r), eventDayStart = balance, eventDayPnl = 0;
  const loss = Math.round(r.initialCapitalMinor * r.maxLossPercent / 100);
  for (const e of events) {
    const day = propDay(e.at,r);
    if (day !== eventDay) { eventDay = day; eventDayStart = balance; eventDayPnl = 0; }
    balance += e.amount;
    if (e.cash) { peak += e.amount; }
    else {
      cyclePnl += e.amount;
      eventDayPnl += e.amount;
      const dailyAllowance = Math.round((r.dailyBasis === 'initial' ? r.initialCapitalMinor : eventDayStart) * r.dailyLossPercent / 100);
      if (eventDayPnl <= -dailyAllowance || balance <= (r.drawdownMode === 'static' ? r.initialCapitalMinor : peak) - loss) historicalBreach = true;
    }
    peak = Math.max(peak,balance);
    if (day < today) dailyStart = balance;
    if (day === today && !e.cash) dayPnl += e.amount;
  }
  const open = trades.filter(t=>t.status==='open');
  const floating = open.reduce((s,t)=>s+(t.floatingMinor ?? 0),0);
  const dailyRemaining = Math.round((r.dailyBasis==='initial'?r.initialCapitalMinor:dailyStart)*r.dailyLossPercent/100) + dayPnl + floating;
  const overallRemaining = balance + floating - ((r.drawdownMode==='static'?r.initialCapitalMinor:peak)-loss);
  const days = new Set(trades.filter(t => ['open','closed'].includes(t.status) && Date.parse(t.openedAt)>=start && Date.parse(t.openedAt)<=end).map(t=>propDay(t.openedAt,r))).size;
  const dueAt = new Date(start + r.payoutDays*86400000).toISOString();
  const distributable = Math.max(0,Math.min(cyclePnl,balance-r.initialCapitalMinor));
  const trader = Math.floor(distributable*r.traderSharePercent/100);
  const warnings: string[] = [];
  if (dailyRemaining <= 0) warnings.push('dailyBreached');
  if (overallRemaining <= 0) warnings.push('overallBreached');
  if (historicalBreach) warnings.push('historicalBreach');
  if (open.length) warnings.push('openPositions');
  if (open.some(t=>t.floatingMinor===null)) warnings.push('unknownEquity');
  if (end >= Date.parse(dueAt)) warnings.push('payoutDue');
  if (days < r.minTradingDays) warnings.push('minimumDays');
  return { balanceMinor:balance,equityMinor:balance+floating,cycleProfitMinor:cyclePnl,dailyPnlMinor:dayPnl+floating,
    dailyRemainingMinor:dailyRemaining,overallRemainingMinor:overallRemaining,tradingDays:days,targetMinor:Math.round(r.initialCapitalMinor*r.profitTargetPercent/100),dueAt,
    payoutEligible: end>=Date.parse(dueAt) && open.length===0 && distributable>0 && days>=r.minTradingDays && !historicalBreach && dailyRemaining>0 && overallRemaining>0 && cyclePnl>=Math.round(r.initialCapitalMinor*r.profitTargetPercent/100),
    distributableMinor:distributable,traderMinor:trader,companyMinor:distributable-trader,warnings };
}

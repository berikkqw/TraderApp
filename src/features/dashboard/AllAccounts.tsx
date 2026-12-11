import type { PortfolioOverview } from '../../../shared/portfolioOverview';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountSummary } from '../../../shared/accounts';
import type { ExchangeBalance, ExchangeConnection } from '../../../shared/exchanges';
import type { PropState } from '../../../shared/propAccounts';
import { Button, Card } from '../../components/ui';
import { BrandLogo } from '../accounts/BrandLogo';
import { useAppStore } from '../../store/app';
import { useAccountsStore } from '../../store/accounts';
import { AlertTriangle, ChevronRight, RefreshCw } from 'lucide-react';

/** Always shows every account, independently of the performance filter above. */
export function AllAccounts({revision,overview,onSelect,selected,onRefresh}:{revision?:string;overview?:PortfolioOverview|null;onSelect?:(id:string,exchange:boolean)=>void;selected?:string|null;onRefresh?:()=>void}) {
  const {t,i18n}=useTranslation();const [accounts,setAccounts]=useState<AccountSummary[]>([]),[exchanges,setExchanges]=useState<ExchangeConnection[]>([]),[props,setProps]=useState<PropState[]>([]),[error,setError]=useState(false),[retry,setRetry]=useState(0);
  const setPage=useAppStore(s=>s.setPage);
  const [syncing,setSyncing]=useState(false),[syncError,setSyncError]=useState(false);
  async function sync() {
    if(syncing)return;setSyncing(true);setSyncError(false);
    try { const results=await Promise.all(exchanges.filter(e=>e.provider==='binance'&&e.hasCredentials).map(e=>window.desktop.invoke('exchange:sync',{id:e.id})));setSyncError(results.some(r=>!r.ok));setRetry(v=>v+1);onRefresh?.(); }
    catch {setSyncError(true);} finally {setSyncing(false);}
  }
  useEffect(()=>{let active=true;async function load(){try{const [a,e]=await Promise.all([window.desktop.invoke('accounts:list',undefined),window.desktop.invoke('exchange:list',undefined)]);if(!e.ok)throw new Error('load');const p=await Promise.all(a.accounts.filter(x=>x.source==='manual').map(x=>window.desktop.invoke('prop:get',{accountId:x.id})));if(!active)return;setAccounts(a.accounts);setExchanges(e.data);setProps(p.flatMap(r=>r.ok&&r.value?[r.value]:[]));setError(p.some(r=>!r.ok));}catch{if(active)setError(true);}}void load();const timer=setInterval(()=>void load(),60000);return()=>{active=false;clearInterval(timer);};},[revision,retry]);
  // Display rounding only: account calculations and detailed values stay unchanged.
  const amount=(raw:string|number)=>{
    const value=Number(raw);
    if(!Number.isFinite(value))return '—';
    return value.toLocaleString(i18n.language,Math.abs(value)>0&&Math.abs(value)<0.01
      ? {maximumSignificantDigits:2} : {maximumFractionDigits:2});
  };
  const money=(n:number,c:string)=>`${amount(n/100)} ${c}`;
  const activeBalances=(rows:ExchangeBalance[])=>rows.filter(b=>Number(b.walletBalance)!==0||(b.equity!==null&&Number(b.equity)!==0))
    .sort((a,b)=>Number(b.asset==='USDT')-Number(a.asset==='USDT'));
  const balance=(label:string,rows:ExchangeBalance[],known:boolean)=>{
    const active=activeBalances(rows),first=active[0];
    const details=active.map(b=>`${b.walletBalance} ${b.asset}${b.equity!==null?' · Equity '+b.equity:''}`).join('\n');
    return <span className="account-summary-balance" key={label}><span className="account-summary-label">{label}</span><strong title={details}>{first?`${amount(first.walletBalance)} ${first.asset}`:known?'0':'—'}</strong>{active.length>1&&<span className="account-summary-more" title={details}>+{active.length-1}</span>}</span>;
  };
  const cardClass='account-summary-card';
  return <Card className="space-y-3" data-testid="all-accounts"><div className="flex items-center justify-between"><h3 className="font-semibold">{t('prop.allAccounts')}</h3>{exchanges.some(e=>e.provider==='binance'&&e.hasCredentials)&&<Button disabled={syncing} onClick={()=>void sync()} aria-label={t('broker.syncNow')} title={t('broker.syncNow')}><RefreshCw size={14} className={syncing?'animate-spin':''}/></Button>}</div>
    {syncError&&<p role="alert" className="text-xs text-warning">{t('accounts.loadError')}</p>}
    {error&&<p className="text-xs text-loss">{t('accounts.loadError')} <Button onClick={()=>setRetry(v=>v+1)}>{t('accounts.retry')}</Button></p>}
    {!accounts.length&&!exchanges.length&&!error&&<Button onClick={()=>setPage('accounts')}>{t('prop.noAccounts')}</Button>}
    <div className="account-summary-grid">
      {accounts.map(a=>{
        const p=props.find(x=>x.accountId===a.id),stats=overview?.manual.find(x=>x.id===a.id);
        const pnl=overview!==undefined&&!stats?null:stats?.pnlMinor??a.closedPnlMinor;
        const warnings=p?.metrics.warnings.filter(w=>['dailyBreached','overallBreached','historicalBreach','payoutDue'].includes(w)).map(w=>t(`prop.${w}`)).join(' · ');
        const detail=[p?`${t('prop.title')} · ${p.rules.company}`:a.broker,t(`accounts.${a.type}`),p?t('prop.due',{date:new Date(p.metrics.dueAt).toLocaleDateString(i18n.language)}):''].filter(Boolean).join(' · ');
        return <button type="button" key={a.id} data-testid={'overview-account-'+a.id} aria-pressed={selected===a.id} className={cardClass} onClick={()=>{if(onSelect){onSelect(a.id,false);return;}try{localStorage.setItem('traderapp.accountHub.tab','journal');}catch{/* Optional persistence. */}useAccountsStore.getState().setType(a.type);void useAccountsStore.getState().select(a.id);setPage('accounts');}}>
          <span className="account-summary-heading"><BrandLogo brand="broker" compact/><span className="account-summary-name" title={a.name}><strong>{a.name}</strong><span title={detail}>{p?'PROP':a.broker} · {t(`accounts.${a.type}`)}</span></span>{warnings&&<span className="text-warning" role="img" aria-label={warnings} title={warnings}><AlertTriangle size={14}/></span>}<ChevronRight size={13} className="account-summary-arrow"/></span>
          <span className="account-summary-primary" title={`${a.currentBalanceMinor/100} ${a.currency}`}>{money(a.currentBalanceMinor,a.currency)}</span>
          <span className="account-summary-footer"><span title={stats?`${t('overview.inflow')}: ${money(stats.depositsMinor,a.currency)} · ${t('overview.outflow')}: ${money(stats.withdrawalsMinor,a.currency)}`:undefined} className={pnl===null||pnl===0?'text-muted':pnl<0?'text-loss':'text-profit'}>P&L {pnl===null?'—':money(pnl,a.currency)}</span>{p&&<time title={detail}>{new Date(p.metrics.dueAt).toLocaleDateString(i18n.language,{day:'2-digit',month:'2-digit'})}</time>}</span>
        </button>;
      })}
      {exchanges.map(e=>{
        const markets=overview?.exchanges.find(x=>x.id===e.id)?.markets??[];
        const results=markets.flatMap(m=>m.assets.filter(a=>a.net!==null&&(Number(a.net)!==0||Number(a.turnover)!==0||a.fills>0)).map(a=>({...a,category:m.category})))
          .sort((a,b)=>Number(b.asset==='USDT')-Number(a.asset==='USDT'));
        const primary=results[0],netDetails=results.map(a=>`${a.category==='linear'?'USD-M':a.category} · P&L ${a.net} ${a.asset} · ${t('overview.turnover')}: ${a.turnover} ${a.asset}`).join('\n');
        const problem=e.syncError??e.futuresError;
        const warning=problem?t(`accountHub.errors.${problem}`):e.provider==='binance'&&!e.categories.includes('linear')?`USD-M · ${t('broker.status.disconnected')}`:null;
        return <button type="button" key={e.id} data-testid={'overview-exchange-'+e.id} aria-pressed={selected==='exchange:'+e.id} className={cardClass} onClick={()=>{if(onSelect){onSelect(e.id,true);return;}try{localStorage.setItem('traderapp.accountHub.tab',e.provider);}catch{/* Optional persistence. */}setPage('accounts');}}>
          <span className="account-summary-heading"><BrandLogo brand={e.provider} compact/><span className="account-summary-name" title={e.name}><strong>{e.name}</strong><span>{e.categories.map(c=>c==='linear'?'USD-M':c==='spot'?'Spot':c).join(' · ')}</span></span>{warning&&<span role="img" aria-label={warning} title={warning} className="text-warning"><AlertTriangle size={14}/></span>}<ChevronRight size={13} className="account-summary-arrow"/></span>
          <span className="account-summary-balances">{e.totalEquityUsd!==null?<span className="account-summary-primary" title={e.totalEquityUsd+' USD'}>{amount(e.totalEquityUsd)} USD</span>:balance('Spot',e.balances,!!e.lastSyncedAt)}{e.futures&&balance('USD-M',e.futures.balances,!!e.lastSyncedAt)}</span>
          <span className="account-summary-footer"><span className={primary?Number(primary.net)<0?'text-loss':Number(primary.net)>0?'text-profit':'text-muted':'text-muted'} title={netDetails||t('overview.selectAccount')}>{primary?`P&L ${amount(primary.net!)} ${primary.asset}`:'P&L —'}{results.length>1&&<span className="account-summary-more">+{results.length-1}</span>}</span><time title={e.lastSyncedAt?`${t('overview.imported')}: ${new Date(e.lastSyncedAt).toLocaleString(i18n.language)}`:t('broker.status.disconnected')}>{e.lastSyncedAt?new Date(e.lastSyncedAt).toLocaleTimeString(i18n.language,{hour:'2-digit',minute:'2-digit'}):'—'}</time></span>
        </button>;
      })}
    </div>
  </Card>;
}

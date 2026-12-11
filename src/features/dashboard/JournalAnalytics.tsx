import { useTranslation } from 'react-i18next';
import type { DashboardCurrency } from '../../../shared/dashboard';
import { Card } from '../../components/ui';

export function Ring({value,label,ratio,color}:{value:string;label:string;ratio:number|null;color:string}) {
  return <div className="journal-ring"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="65" fill="none" stroke="var(--border-default)" strokeWidth="5"/>{ratio!==null&&<circle cx="80" cy="80" r="65" fill="none" stroke={color} strokeWidth="6" pathLength="100" strokeDasharray={`${Math.max(0,Math.min(100,ratio))} 100`} transform="rotate(-90 80 80)"/>}</svg><div><strong>{value}</strong><span>{label}</span></div></div>;
}
export function JournalAnalytics({currency}:{currency:DashboardCurrency|undefined}) {
  const {t,i18n}=useTranslation(),language=i18n.resolvedLanguage;
  const count=currency?.performance.tradeCount??0, win= count?currency!.performance.wins/count*100:null,loss=count?currency!.performance.losses/count*100:null;
  const percent=(n:number|null)=>n===null?'—':`${n.toLocaleString(language,{maximumFractionDigits:1})}%`;
  const money=(n:number)=>n.toLocaleString(language,{minimumFractionDigits:2,maximumFractionDigits:2});
  const daily=currency?.days??[],max=Math.max(1,...daily.map(d=>Math.abs(d.value)));
  const dailyTitle=language==='kk'?'Күндік пайда / шығын':language==='en'?'Profit per day':'Прибыль по дням';
  const dailyHint=language==='kk'?'Соңғы 31 сауда күні · жабылған мәмілелер':language==='en'?'Last 31 trading days · closed trades':'Последний 31 торговый день · закрытые сделки';
  return <div className="journal-analytics" data-testid="journal-analytics">
    <div className="journal-rings">
      <Card title={t('dashboard.winRate')}><Ring value={percent(win)} label={t('dashboard.win')} ratio={win} color="var(--text-primary)"/><p className="journal-ring-caption">{t('dashboard.sample',{count})}</p></Card>
      <Card title={t('dashboard.pnl')}><Ring value={count?money((currency?.totalPnlMinor??0)/100):'—'} label={currency?.currency??'P&L'} ratio={count?100:null} color="var(--blue)"/><p className="journal-ring-caption">{t('dashboard.closedOnly')}</p></Card>
      <Card title={t('dashboard.loss')}><Ring value={percent(loss)} label={t('dashboard.loss')} ratio={loss} color="var(--negative)"/><p className="journal-ring-caption">{t('dashboard.sample',{count})}</p></Card>
    </div>
    <Card title={`${dailyTitle} · ${currency?.currency??'—'}`} subtitle={dailyHint} className="journal-daily">
      {daily.length?<div className="journal-daily-scroll">{daily.map(d=><div key={d.label} className="journal-daily-row"><time dateTime={d.label}>{new Date(d.label+'T00:00:00Z').toLocaleDateString(language,{day:'2-digit',month:'short',timeZone:'UTC'})}</time><div className="journal-daily-track"><span style={{left:d.value<0?`${50-Math.abs(d.value)/max*50}%`:'50%',width:`${Math.abs(d.value)/max*50}%`,background:d.value<0?'var(--negative)':'var(--positive)'}}/></div><strong className={d.value<0?'text-loss':'text-profit'}>{d.value>0?'+':''}{money(d.value)}</strong></div>)}</div>:<p className="journal-no-data">{t('dashboard.noData')}</p>}
    </Card>
  </div>;
}

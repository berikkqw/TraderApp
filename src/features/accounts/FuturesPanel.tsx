import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { ExchangeSnapshot } from '../../../shared/exchanges';
import { Button, Card, DataTable } from '../../components/ui';

export function FuturesPanel({data}:{data:NonNullable<ExchangeSnapshot['futures']>}) {
  const {t,i18n}=useTranslation();const [page,setPage]=useState(0);
  return <Card className="p-5 space-y-4" data-testid="binance-futures">
    <h3 className="font-semibold">Binance USD-M Futures</h3>
    <p className="text-xs text-muted">{t('accountHub.futuresHint')}</p>
    <div className="overflow-auto"><DataTable compact><thead><tr>{['asset','walletBalance','available','equity'].map(k=><th key={k}>{t(`accountHub.${k}`)}</th>)}</tr></thead><tbody>{data.balances.map(b=><tr key={b.asset}><th>{b.asset}</th><td>{b.walletBalance}</td><td>{b.available}</td><td>{b.equity}</td></tr>)}</tbody></DataTable></div>
    <h4>{t('accountHub.incomeHistory')}</h4>
    {data.truncated&&<p role="alert" className="text-warning">{t('accountHub.warnings.HISTORY_TRUNCATED')}</p>}
    {!data.income.length?<p className="text-muted">{t('accountHub.noHistory')}</p>:<div className="overflow-auto"><DataTable compact><thead><tr>{['date','symbol','category','asset','realizedPnl'].map(k=><th key={k}>{t(`accountHub.${k}`)}</th>)}</tr></thead><tbody>{data.income.slice(page*25,page*25+25).map(i=><tr key={`${i.type}:${i.externalId}`}><td>{new Date(i.occurredAt).toLocaleString(i18n.language)}</td><td>{i.symbol||'—'}</td><td>{i.type}</td><td>{i.asset}</td><td className={i.amount.startsWith('-')?'text-loss':'text-profit'}>{i.amount}</td></tr>)}</tbody></DataTable></div>}
    <div className="flex gap-3 justify-end"><Button disabled={!page} onClick={()=>setPage(v=>v-1)}>{t('accountHub.previous')}</Button><span>{page+1} / {Math.max(1,Math.ceil(data.income.length/25))}</span><Button disabled={(page+1)*25>=data.income.length} onClick={()=>setPage(v=>v+1)}>{t('accountHub.next')}</Button></div>
  </Card>;
}

import { QuickTradeForm } from './QuickTradeForm';
import type { SignalChoice, PropState } from '../../../shared/propAccounts';
import type { ArchivedSignal } from '../../../shared/signalArchive';
import { TradeReminders } from './TradeReminders';
import { signedPips, tradeEntryWarnings } from '../../domain/tradeEntryWarnings';
import { strategyText, type StrategySummary } from '../../../shared/strategies';
import { InfoNote } from '../../components/ui/InfoNote';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountSummary } from '../../../shared/accounts';
import type { Instrument } from '../../../shared/instruments';
import type { ManualLedgerInput, ManualLedgerRow, ManualLedgerSnapshot } from '../../../shared/manualLedger';
import { calculateManualResult } from '../../domain/manualLedger';
import { formatMoneyInput, parseMoneyInput } from '../../domain/accounts';
import { useAccountsStore } from '../../store/accounts';
import { Button, Card, Input, Select, Textarea } from '../../components/ui';
import { Modal } from './Modal';

export function ManualLedger({ account, compact = false }: { account: AccountSummary; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const [signals,setSignals]=useState<SignalChoice[]>([]);
  const [signalPage,setSignalPage]=useState(0);
  const [selectedSignal,setSelectedSignal]=useState<ArchivedSignal|null>(null);
  const [strategyNames,setStrategyNames]=useState<StrategySummary[]>([]);
  useEffect(()=>{let active=true;void window.desktop.invoke('strategies:list',undefined).then(r=>{if(active)setStrategyNames(r);}).catch(()=>{});return()=>{active=false;};},[]);
  const [data, setData] = useState<ManualLedgerSnapshot | null>(null);
  const [revision, setRevision] = useState(0);
  const [editor, setEditor] = useState<ManualLedgerRow | 'new' | null>(null);
  const [removing, setRemoving] = useState<ManualLedgerRow | null>(null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState('');
  const [page, setPage] = useState(0);
  useEffect(()=>{let active=true;const refresh=()=>{void window.desktop.invoke('prop:signals',{accountId:account.id}).then(r=>{if(active&&r.ok)setSignals(r.value);}).catch(()=>{});};refresh();const timer=window.setInterval(refresh,30000);return()=>{active=false;window.clearInterval(timer);};},[account.id,revision]);
  const money = (value: number) => `${formatMoneyInput(value)} ${account.currency}`;
  useEffect(() => {
    let active = true; setData(null); setError('');
    void window.desktop.invoke('ledger:list', { accountId: account.id }).then(result => {
      if (!active) return;
      if (result.ok) setData(result.value); else setError(result.error);
    }).catch(() => { if (active) setError('PLANNING_FAILED'); });
    return () => { active = false; };
  }, [account.id, account.updatedAt, account.closedPnlMinor, revision]);
  async function saved() {
    setRevision(value => value + 1); setPage(0);
    try { await useAccountsStore.getState().applyExternalDetails(await window.desktop.invoke('accounts:get', { id: account.id })); }
    catch { setError('PLANNING_FAILED'); }
  }
  async function remove() {
    if (!removing || busy) return; setBusy(true); setError('');
    try {
      const result = await window.desktop.invoke('ledger:delete', { id: removing.trade.id, expectedUpdatedAt: removing.trade.updatedAt });
      if (!result.ok) { setError(result.error); return; }
      setRemoving(null); await saved();
    } catch { setError('PLANNING_FAILED'); } finally { setBusy(false); }
  }
  return <Card className="space-y-4 p-5" data-testid="manual-ledger">
    <div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">{t(compact ? 'quickTrade.history' : 'manualLedger.title')}</h3><Button variant="primary" onClick={() => {setSelectedSignal(null);setEditor('new');}}>{t(compact ? 'quickTrade.title' : 'manualLedger.add')}</Button></div>
    <InfoNote>{t(compact ? 'quickTrade.subtitle' : 'manualLedger.hint')}</InfoNote>
    {error && <p role="alert" className="text-sm text-loss">{error==='PROP_HISTORY_LOCKED'?t('prop.historyLocked'):t(`dailyPlan.errors.${error}`)} <Button onClick={() => setRevision(value => value + 1)}>{t('accounts.retry')}</Button></p>}
    {data && !compact && <>
      <dl className="grid gap-4 sm:grid-cols-3">{(['grossMinor','commissionMinor','feesMinor','swapMinor','netMinor','floatingMinor','equityMinor'] as const).map(key => <div key={key}><dt className="text-xs text-muted">{t(`manualLedger.${key}`)}</dt><dd className="mt-1 font-mono text-sm">{money(data[key])}</dd></div>)}</dl>
      <p className="text-xs text-muted">{t('manualLedger.summaryHint')}</p>
      {data.unvaluedOpenCount > 0 && <p className="text-xs text-warning">{t('manualLedger.unvalued', { count: data.unvaluedOpenCount })}</p>}
      {!data.rows.length ? <p className="py-4 text-sm text-muted">{t('manualLedger.empty')}</p> : <div className="overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr>{['instrument','status','entryPrice','price','lots','grossMinor','commissionMinor','feesMinor','swapMinor','netMinor','actions'].map(key => <th key={key} className="whitespace-nowrap p-2 text-muted">{t(`manualLedger.${key}`)}</th>)}</tr></thead><tbody>{data.rows.slice(page * 20, page * 20 + 20).map(row => <tr key={row.trade.id} className="border-t border-line">
        <td className="p-2 font-semibold">{row.trade.symbol}{row.signal&&<span className="block text-xs">3/3 · {row.signal.event.analyzerId.toUpperCase()} · {new Date(row.signal.event.time*1000).toLocaleString()}</span>}<span className="block text-[10px] text-accent">{strategyNames.find(s=>s.id===row.trade.strategyId) ? strategyText(strategyNames.find(s=>s.id===row.trade.strategyId)!,i18n.language==='en'?'en':i18n.language==='kk'?'kk':'ru').name : ''}</span><span className="block text-muted">{row.trade.side.toUpperCase()}</span><span className="block text-muted">{row.input.pipSize ? `${signedPips(row.trade.entry,row.input.price,row.input.pipSize,row.trade.side)?.toFixed(2)} ${t('entryUpdate.pips')}` : ''}</span></td><td className="p-2">{t(`manualLedger.${row.trade.status}`)}<span className="block whitespace-nowrap text-muted">{new Date(row.input.valuedAt).toLocaleString()}</span></td>
        <td className="p-2 font-mono">{row.trade.entry}</td><td className="p-2 font-mono">{row.input.price}</td><td className="p-2 font-mono">{row.trade.lots}</td><td className="p-2 font-mono">{money(row.grossMinor)}</td><td className="p-2 font-mono">{money(row.input.commissionMinor)}</td><td className="p-2 font-mono">{money(row.input.feesMinor)}</td><td className="p-2 font-mono">{money(row.input.swapMinor)}</td><td className={`p-2 font-mono ${row.netMinor < 0 ? 'text-loss' : 'text-accent'}`}>{money(row.netMinor)}</td>
        <td className="p-2"><div className="flex gap-2"><Button onClick={() => setEditor(row)}>{t('accounts.edit')}</Button><Button onClick={() => setRemoving(row)}>{t('accounts.delete')}</Button></div></td>
      </tr>)}</tbody></table></div>}
      {data.rows.length > 20 && <div className="flex items-center justify-end gap-3"><Button disabled={page === 0} onClick={() => setPage(page - 1)}>←</Button><span>{page + 1} / {Math.ceil(data.rows.length / 20)}</span><Button disabled={(page + 1) * 20 >= data.rows.length} onClick={() => setPage(page + 1)}>→</Button></div>}
    </>}
    {compact && data && <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{['instrument','entryPrice','price','stopLoss','lots','valuedAt','netMinor'].map(k=><th key={k} className="p-2 text-xs text-muted">{t('manualLedger.'+k)}</th>)}</tr></thead><tbody>{data.rows.filter(r=>r.trade.status==='closed').slice(page*20,page*20+20).map(row=><tr key={row.trade.id} className="border-t border-line"><td className="p-2"><button className="underline" onClick={()=>setEditor(row)}>{row.trade.symbol} · {row.trade.side.toUpperCase()}</button></td><td className="p-2">{row.trade.entry}</td><td className="p-2">{row.input.price}</td><td className="p-2">{row.input.stopLoss ?? '—'}</td><td className="p-2">{row.trade.lots}</td><td className="p-2">{new Date(row.input.valuedAt).toLocaleString()}</td><td className="p-2">{money(row.netMinor)}</td></tr>)}</tbody></table>{data.rows.filter(r=>r.trade.status==='closed').length>20 && <div className="flex justify-end gap-2"><Button disabled={!page} onClick={()=>setPage(p=>p-1)}>←</Button><span>{page+1}</span><Button disabled={(page+1)*20>=data.rows.filter(r=>r.trade.status==='closed').length} onClick={()=>setPage(p=>p+1)}>→</Button></div>}</div>}
    <details open={compact || undefined} className="border-t border-line pt-3"><summary className="cursor-pointer text-sm font-semibold">{t('prop.signals')}</summary>{!compact && <p className="my-2 text-xs text-muted">{t('prop.signalHint')}</p>}
      {!signals.length&&<p className="text-xs text-muted">{t('prop.noSignals')}</p>}
      <div className="grid gap-2 sm:grid-cols-2">{signals.slice(signalPage*10,signalPage*10+10).map(s=><Button key={s.id} className="!block !text-left" onClick={()=>{setSelectedSignal(s);setEditor('new');}}><span className="block text-xs">3/3 · {s.symbol} · {s.timeframe} → {s.confirmation} · {s.event.zone?.direction.toUpperCase()} · {s.event.analyzerId.toUpperCase()}</span><span className="block text-[11px] text-muted">{new Date(s.event.time*1000).toLocaleString()}{!compact && <> · {s.linkedTrades} · {money(s.netMinor)}</>}</span></Button>)}</div>
      {signals.length>10&&<div className="flex justify-end gap-3 mt-2"><Button disabled={!signalPage} onClick={()=>setSignalPage(p=>p-1)}>←</Button><span>{signalPage+1} / {Math.ceil(signals.length/10)}</span><Button disabled={(signalPage+1)*10>=signals.length} onClick={()=>setSignalPage(p=>p+1)}>→</Button></div>}
    </details>
    {editor && (compact || editor === 'new' ? <QuickTradeForm account={account} selectedSignal={selectedSignal} existing={editor === 'new' ? undefined : editor} onClose={() => setEditor(null)} onSaved={saved} /> : <LedgerForm account={account} selectedSignal={selectedSignal} existing={editor} onClose={() => setEditor(null)} onSaved={saved} />)}
    {removing && <Modal title={t('accounts.delete')} busy={busy} onClose={() => setRemoving(null)}><p className="mb-5 text-sm">{t('manualLedger.deleteHint')}</p><div className="flex justify-end gap-3"><Button disabled={busy} onClick={() => setRemoving(null)}>{t('accounts.cancel')}</Button><Button disabled={busy} onClick={() => void remove()}>{t('accounts.delete')}</Button></div></Modal>}
  </Card>;
}

function localDate(value: string): string { const date = new Date(value); return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 23); }
function LedgerForm({ account, existing, selectedSignal, onClose, onSaved }: { account: AccountSummary; existing?: ManualLedgerRow; selectedSignal:ArchivedSignal|null; onClose(): void; onSaved(): Promise<void> }) {
  const { t, i18n } = useTranslation(); const initial = existing?.input;
  const chosen=existing?.signal??(!existing?selectedSignal:null);
  const [signalId,setSignalId]=useState(initial?.signalId??chosen?.id??'');
  const [signalChoices,setSignalChoices]=useState<SignalChoice[]>([]);
  const [prop,setProp]=useState<PropState|null>(null);
  useEffect(()=>{let active=true;void window.desktop.invoke('prop:signals',{accountId:account.id}).then(r=>{if(active&&r.ok)setSignalChoices(r.value);}).catch(()=>{});void window.desktop.invoke('prop:get',{accountId:account.id}).then(r=>{if(active&&r.ok)setProp(r.value);}).catch(()=>{});return()=>{active=false;};},[account.id]);
  const [id] = useState(initial?.id ?? crypto.randomUUID());
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [strategies, setStrategies] = useState<StrategySummary[]>([]);
  const [strategyId, setStrategyId] = useState(initial?.strategyId ?? chosen?.event.strategyId ?? '');
  const [stopLoss, setStopLoss] = useState(initial?.stopLoss == null ? chosen?.event.stopLoss == null ? '' : String(chosen.event.stopLoss) : String(initial.stopLoss));
  const [pipSize, setPipSize] = useState(String(initial?.pipSize ?? 0.0001));
  const [riskLimit, setRiskLimit] = useState(1);
  useEffect(() => { let active=true; void window.desktop.invoke('strategies:list',undefined).then(r=>{if(active)setStrategies(r);}).catch(()=>{}); void window.desktop.invoke('planning:get-settings',undefined).then(r=>{if(active&&r.ok)setRiskLimit(r.value.maxRiskPercent);}).catch(()=>{});return()=>{active=false;};},[]);
  const cryptoAccount = /binance|bybit/i.test(account.broker);
  const defaultInstrument = cryptoAccount ? 'instrument:BTCUSDT' : 'instrument:EURUSD';
  const [instrumentId, setInstrumentId] = useState(initial?.instrumentId ?? defaultInstrument);
  const [status, setStatus] = useState<'open' | 'closed'>(initial?.status ?? 'closed');
  const [side, setSide] = useState<'buy' | 'sell'>(initial?.side ?? chosen?.event.zone?.direction ?? 'buy');
  const [method, setMethod] = useState<'contract' | 'tick'>(initial?.method ?? 'contract');
  const [profitCurrency, setProfitCurrency] = useState(initial?.profitCurrency ?? 'USD');
  const [entry, setEntry] = useState(initial ? String(initial.entry) : chosen?.event.entry == null ? '' : String(chosen.event.entry));
  const [price, setPrice] = useState(initial ? String(initial.price) : '');
  const [lots, setLots] = useState(initial ? String(initial.lots) : '0.01');
  const [contract, setContract] = useState(initial ? String(initial.contractSize) : '100000');
  const [tickSize, setTickSize] = useState(initial ? String(initial.tickSize) : '0.0001');
  const [tickValue, setTickValue] = useState(initial ? String(initial.tickValue) : '10');
  const [rate, setRate] = useState(initial ? String(initial.conversionRate) : account.currency === 'USD' ? '1' : '');
  const [commission, setCommission] = useState(formatMoneyInput(initial?.commissionMinor ?? 0));
  const [fees, setFees] = useState(formatMoneyInput(initial?.feesMinor ?? 0));
  const [swap, setSwap] = useState(formatMoneyInput(initial?.swapMinor ?? 0));
  const [override, setOverride] = useState(initial?.grossOverrideMinor == null ? '' : formatMoneyInput(initial.grossOverrideMinor));
  const [opened, setOpened] = useState(localDate(initial?.openedAt ?? new Date().toISOString()));
  const [valued, setValued] = useState(localDate(initial?.valuedAt ?? new Date().toISOString()));
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    let active = true;
    void window.desktop.invoke('instruments:list', undefined).then(items => {
      if (!active) return;
      setInstruments(items);
      if (!initial) {
        const item = items.find(value => chosen ? value.symbol===chosen.symbol : value.id === defaultInstrument);
        if (item) {
          setInstrumentId(item.id);
          setContract(cryptoAccount && item.assetClass==='crypto' ? '1' : item.contractSize === null ? '' : String(item.contractSize));
          setTickSize(item.pipSize === null ? '' : String(item.pipSize)); setTickValue(item.pipValue === null ? '' : String(item.pipValue));
          setPipSize(String(item.pipSize ?? (item.assetClass==='crypto'?0.01:0.0001)));
          setProfitCurrency(item.quoteCurrency); setRate(item.quoteCurrency === account.currency ? '1' : '');
        }
      }
    }).catch(() => { if (active) setError('INSTRUMENT_NOT_FOUND'); });
    return () => { active = false; };
  }, [initial, account.currency, defaultInstrument, cryptoAccount, chosen]);
  function selectInstrument(value: string) {
    setInstrumentId(value); const item = instruments.find(instrument => instrument.id === value); if (!item) return; setPipSize(String(item.pipSize ?? (item.assetClass==='crypto'?0.01:0.0001)));
    setContract(cryptoAccount && item.assetClass === 'crypto' ? '1' : item.contractSize === null ? '' : String(item.contractSize)); setTickSize(item.pipSize === null ? '' : String(item.pipSize)); setTickValue(item.pipValue === null ? '' : String(item.pipValue));
    setProfitCurrency(method === 'contract' ? item.quoteCurrency : item.pipValueCurrency);
    setRate((method === 'contract' ? item.quoteCurrency : item.pipValueCurrency) === account.currency ? '1' : ''); setOverride('');
  }
  const numeric = (value: string) => value.trim() ? Number(value.replace(',', '.')) : NaN;
  const cash = (value: string) => parseMoneyInput(value.replace(',', '.'));
  function input(): ManualLedgerInput {
    return { id, signalId:signalId||null, expectedUpdatedAt: initial?.expectedUpdatedAt ?? null, accountId: account.id, instrumentId, side, status,
      entry: numeric(entry), price: numeric(price), lots: numeric(lots), method,
      contractSize: method === 'contract' ? numeric(contract) : 1, tickSize: method === 'tick' ? numeric(tickSize) : 1, tickValue: method === 'tick' ? numeric(tickValue) : 1,
      profitCurrency, conversionRate: profitCurrency === account.currency ? 1 : numeric(rate), commissionMinor: cash(commission), feesMinor: cash(fees), swapMinor: cash(swap),
      grossOverrideMinor: override.trim() ? cash(override) : null, openedAt: new Date(opened).toISOString(), valuedAt: new Date(valued).toISOString(), notes, strategyId: strategyId || null, stopLoss: stopLoss.trim() ? numeric(stopLoss) : null, pipSize: numeric(pipSize) };
  }
  let result: ReturnType<typeof calculateManualResult> | null = null;
  try { result = calculateManualResult({ ...input(), accountCurrency: account.currency }); } catch { /* Incomplete input is shown below. */ }
  let riskMinor: number | null = null;
  try { if (stopLoss.trim()) riskMinor = Math.max(0,-calculateManualResult({...input(),price:numeric(stopLoss),grossOverrideMinor:null,accountCurrency:account.currency}).netMinor); } catch { /* Incomplete stop calculation. */ }
  const propReasons:string[]=[];
  if(prop&&status==='open') {
    if(riskMinor===null) propReasons.push(t('prop.noStop'));
    else { if(riskMinor>prop.rules.initialCapitalMinor*prop.rules.maxRiskPercent/100)propReasons.push(t('prop.riskExceeded'));if(riskMinor>=prop.metrics.dailyRemainingMinor)propReasons.push(t('prop.dailyBreached'));if(riskMinor>=prop.metrics.overallRemainingMinor)propReasons.push(t('prop.overallBreached')); }
    if(prop.metrics.warnings.includes('historicalBreach'))propReasons.push(t('prop.historicalBreach'));
  }
  function selectSignal(value:string){setSignalId(value);const s=signalChoices.find(x=>x.id===value);if(!s)return;const instrument=instruments.find(i=>i.symbol===s.symbol);if(instrument)selectInstrument(instrument.id);setSide(s.event.zone?.direction??'buy');setStrategyId(s.event.strategyId);if(s.event.entry)setEntry(String(s.event.entry));if(s.event.stopLoss)setStopLoss(String(s.event.stopLoss));}
  const warnings = tradeEntryWarnings({strategyId:strategyId||null,stopLoss:stopLoss.trim()?numeric(stopLoss):null,entry:numeric(entry),side,riskMinor,balanceMinor:account.currentBalanceMinor,maxRiskPercent:riskLimit});
  const pips = signedPips(numeric(entry),numeric(price),numeric(pipSize),side);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (busy) return;
    if (!result) { setError('VALIDATION_ERROR'); return; }
    if (!confirm) { setConfirm(true); return; }
    setBusy(true); setError('');
    try {
      const response = await window.desktop.invoke('ledger:save', input());
      if (!response.ok) { setError(response.error); setConfirm(false); return; }
      // Close before refreshing so a refresh error cannot lead to a duplicate write.
      onClose(); await onSaved();
    } catch { setError('PLANNING_FAILED'); } finally { setBusy(false); }
  }
  const amount = (value: number) => `${formatMoneyInput(value)} ${account.currency}`;
  const field = (label: string, value: string, setter: (value: string) => void, type = 'text', required = true) => <label className="block space-y-2 text-xs text-muted"><span>{t(`manualLedger.${label}`)}</span><Input aria-label={t(`manualLedger.${label}`)} type={type} step={type === 'datetime-local' ? 'any' : undefined} inputMode={type === 'text' ? 'decimal' : undefined} required={required} value={value} onChange={event => setter(event.target.value)} /></label>;
  return <Modal title={t('manualLedger.add')} onClose={onClose} busy={busy} testId="manual-ledger-form"><form onSubmit={event => void submit(event)} className="space-y-5">
    <TradeReminders warnings={warnings}/>
    {propReasons.length>0&&<p role="alert" className="text-sm text-warning">{t('prop.riskWarning',{reasons:propReasons.join(' · ')})}</p>}
    {prop?.rules.notes&&<details><summary className="text-xs cursor-pointer">{t('prop.notes')}</summary><p className="whitespace-pre-wrap text-xs">{prop.rules.notes}</p></details>}
    {!confirm && <fieldset disabled={busy} className="space-y-4">
      <label className="block space-y-2 text-xs text-muted">{t('prop.signal')}<Select value={signalId} onChange={e=>selectSignal(e.target.value)}><option value="">{t('prop.noSignal')}</option>{chosen&&!signalChoices.some(s=>s.id===chosen.id)&&<option value={chosen.id}>3/3 · {chosen.symbol} · {chosen.event.analyzerId}</option>}{signalChoices.map(s=><option key={s.id} value={s.id}>3/3 · {s.symbol} · {s.event.analyzerId} · {s.event.zone?.direction.toUpperCase()} · {new Date(s.event.time*1000).toLocaleString()}</option>)}</Select></label>
      {signalId&&<p className="text-xs text-muted">{t('prop.signalHint')} {t('prop.signalMismatch')}</p>}
      <InfoNote>{t('manualLedger.specHint')}</InfoNote>
      <label className="block space-y-2 text-xs text-muted">{t('entryUpdate.strategy')}<Select aria-label={t('entryUpdate.strategy')} value={strategyId} onChange={e=>setStrategyId(e.target.value)}><option value="">{t('entryUpdate.noStrategy')}</option>{strategies.map(s=><option key={s.id} value={s.id}>{strategyText(s,i18n.language==='kk'?'kk':i18n.language==='en'?'en':'ru').name}</option>)}</Select></label>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="space-y-2 text-xs text-muted">{t('manualLedger.instrument')}<Select aria-label={t('manualLedger.instrument')} value={instrumentId} onChange={event => selectInstrument(event.target.value)}>{instruments.map(item => <option key={item.id} value={item.id}>{item.symbol}</option>)}</Select></label>
        <label className="space-y-2 text-xs text-muted">{t('manualLedger.status')}<Select aria-label={t('manualLedger.status')} value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="closed">{t('manualLedger.closed')}</option><option value="open">{t('manualLedger.open')}</option></Select></label>
        <label className="space-y-2 text-xs text-muted">{t('manualLedger.side')}<Select aria-label={t('manualLedger.side')} value={side} onChange={event => setSide(event.target.value as typeof side)}><option value="buy">BUY</option><option value="sell">SELL</option></Select></label>
        {field('stopLoss', stopLoss, setStopLoss, 'text', false)}{field('pipSize', pipSize, setPipSize)}{field('lots', lots, setLots)}{field('entryPrice', entry, setEntry)}{field(status === 'closed' ? 'exitPrice' : 'currentPrice', price, setPrice)}
        {field('openedAt', opened, setOpened, 'datetime-local')}{field('valuedAt', valued, setValued, 'datetime-local')}
        <label className="space-y-2 text-xs text-muted">{t('manualLedger.method')}<Select value={method} onChange={event => { setMethod(event.target.value as typeof method); setProfitCurrency(account.currency); setRate('1'); setContract(''); setTickSize(''); setTickValue(''); }}>{(['contract', 'tick'] as const).map(value => <option key={value} value={value}>{t(`manualLedger.${value}`)}</option>)}</Select></label>
        {method === 'contract' ? field('contractSize', contract, setContract) : <>{field('tickSize', tickSize, setTickSize)}{field('tickValue', tickValue, setTickValue)}</>}
        <label className="space-y-2 text-xs text-muted">{t('manualLedger.profitCurrency')}<Input aria-label={t('manualLedger.profitCurrency')} value={profitCurrency} required maxLength={8} onChange={event => { setProfitCurrency(event.target.value.toUpperCase()); setRate(''); }} /></label>
        {profitCurrency !== account.currency && <div>{field('rate', rate, setRate)}<p className="mt-1 text-xs text-muted">1 {profitCurrency} = {rate || '?'} {account.currency}</p></div>}
        {field('commission', commission, setCommission)}{field('fees', fees, setFees)}{field('swap', swap, setSwap)}
      </div>
      <p className="text-xs leading-6 text-muted">{t('manualLedger.costHint', { currency: account.currency })}</p>
      <details><summary className="cursor-pointer text-xs text-muted">{t('manualLedger.override')}</summary><div className="mt-3">{field('grossOverride', override, setOverride, 'text', false)}<p className="mt-2 text-xs text-muted">{t('manualLedger.overrideHint')}</p></div></details>
      <label className="block space-y-2 text-xs text-muted">{t('manualLedger.notes')}<Textarea value={notes} maxLength={10000} onChange={event => setNotes(event.target.value)} /></label>
    </fieldset>}
    {result ? <div className="space-y-2 rounded-xl border border-accent/20 bg-accent/5 p-4 text-sm" aria-live="polite">
      <p className="text-xs text-muted">{override.trim() ? t('manualLedger.override') : method === 'contract' ? `(${side === 'buy' ? `${price} − ${entry}` : `${entry} − ${price}`}) × ${lots} × ${contract} × ${profitCurrency === account.currency ? '1' : rate}` : `(${side === 'buy' ? `${price} − ${entry}` : `${entry} − ${price}`}) ÷ ${tickSize} × ${tickValue} × ${lots} × ${profitCurrency === account.currency ? '1' : rate}`}</p>
      <p>{t('manualLedger.grossMinor')}: {amount(result.grossMinor)}</p>
      <p>{amount(result.grossMinor)} − {commission} − {fees} + ({swap}) = <strong>{amount(result.netMinor)}</strong></p>
      <p>{t(status === 'closed' ? 'manualLedger.balanceAfter' : 'manualLedger.openNotice')}{status === 'closed' && `: ${amount(account.currentBalanceMinor - (existing?.trade.status === 'closed' ? existing.netMinor : 0) + result.netMinor)}`}</p>
    </div> : <p className="text-xs text-muted">{t('manualLedger.incomplete')}</p>}
    {pips!==null&&<p className="text-sm font-semibold" data-testid="ledger-pips">{t('entryUpdate.pips')}: {pips.toFixed(2)}</p>}
    {confirm && <p className="text-sm">{t('manualLedger.confirm')}</p>}
    {error && <p role="alert" className="text-sm text-loss">{t(`dailyPlan.errors.${error}`)}</p>}
    <div className="flex justify-end gap-3"><Button type="button" disabled={busy} onClick={() => confirm ? setConfirm(false) : onClose()}>{t(confirm ? 'dailyPlan.back' : 'accounts.cancel')}</Button><Button type="submit" variant="primary" disabled={busy || !result || !instruments.length || warnings.includes('WRONG_STOP') || !Number.isFinite(numeric(pipSize)) || numeric(pipSize)<=0}>{t(confirm ? 'dailyPlan.confirm' : 'dailyPlan.saveReview')}</Button></div>
  </form></Modal>;
}

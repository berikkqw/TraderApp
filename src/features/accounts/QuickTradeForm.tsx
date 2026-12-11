import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountSummary } from '../../../shared/accounts';
import type { Instrument } from '../../../shared/instruments';
import type { SignalChoice, PropState } from '../../../shared/propAccounts';
import type { ArchivedSignal } from '../../../shared/signalArchive';
import type { ManualLedgerInput, ManualLedgerRow } from '../../../shared/manualLedger';
import { quickTradeSize } from '../../domain/quickTrade';
import { calculateManualResult } from '../../domain/manualLedger';
import { Button, Input, Select } from '../../components/ui';
import { Modal } from './Modal';

const localTime = (value: string) => { const d = new Date(value); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 23); };
const number = (value: string) => value.trim() ? Number(value.replace(',', '.')) : NaN;
const commissionKey = 'traderapp.quickTrade.commissionPerLot';
const savedCommission = () => { try { return localStorage.getItem(commissionKey) ?? ''; } catch { return ''; } };

export function QuickTradeForm({ account, selectedSignal, existing, onClose, onSaved }: { account: AccountSummary; selectedSignal: ArchivedSignal | null; existing?: ManualLedgerRow; onClose(): void; onSaved(): Promise<void> }) {
  const { t } = useTranslation();
  const initial = existing?.input;
  const [id] = useState(initial?.id ?? crypto.randomUUID());
  const [instruments, setInstruments] = useState<Instrument[]>([]);
  const [signals, setSignals] = useState<SignalChoice[]>([]);
  const [prop, setProp] = useState<PropState | null>(null);
  const [riskPercent, setRiskPercent] = useState(1);
  const [ready, setReady] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [hasOpen, setHasOpen] = useState(false);
  const [instrumentId, setInstrumentId] = useState(initial?.instrumentId ?? '');
  const [signalId, setSignalId] = useState(initial?.signalId ?? selectedSignal?.id ?? '');
  const [side, setSide] = useState<'buy' | 'sell'>(initial?.side ?? selectedSignal?.event.zone?.direction ?? 'buy');
  const [entry, setEntry] = useState(String(initial?.entry ?? selectedSignal?.event.entry ?? ''));
  const [close, setClose] = useState(String(initial?.price ?? ''));
  const [stop, setStop] = useState(String(initial?.stopLoss ?? selectedSignal?.event.stopLoss ?? ''));
  const [target, setTarget] = useState(String(initial?.takeProfit ?? selectedSignal?.event.takeProfit ?? ''));
  // Commission is entered per 1 lot (round turn, account currency) and multiplied by the automatic lot.
  const [commission, setCommission] = useState(initial ? (initial.lots > 0 ? String(Number((initial.commissionMinor / 100 / initial.lots).toFixed(4))) : '0') : savedCommission());
  const [opened, setOpened] = useState(localTime(initial?.openedAt ?? new Date().toISOString()));
  const [closed, setClosed] = useState(localTime(initial?.valuedAt ?? new Date().toISOString()));
  useEffect(() => {
    let active = true;
    void Promise.all([window.desktop.invoke('instruments:list', undefined), window.desktop.invoke('prop:signals', { accountId: account.id }), window.desktop.invoke('prop:get', { accountId: account.id }), window.desktop.invoke('planning:get-settings', undefined), window.desktop.invoke('ledger:list', { accountId: account.id })]).then(([items, ss, pp, settings, ledger]) => {
      if (!active) return;
      if (!ss.ok || !settings.ok || !ledger.ok || (account.isProp && !pp.ok)) throw new Error('load');
      setInstruments(items); setSignals(ss.value); setProp(pp.ok ? pp.value : null);
      setRiskPercent(settings.value.maxRiskPercent);
      setHasOpen(ledger.value.rows.some(row => row.trade.status === 'open'));
      if (!initial) setInstrumentId(items.find(i => i.symbol === selectedSignal?.symbol)?.id ?? items.find(i => i.symbol === 'EURUSD')?.id ?? '');
      setReady(true);
    }).catch(() => { if (active) setError(t('quickTrade.failed')); });
    return () => { active = false; };
  }, [account.id, account.isProp, initial, selectedSignal, t]);
  const instrument = instruments.find(i => i.id === instrumentId);
  const commissionPerLot = commission.trim() ? number(commission) : 0;
  const validCommission = Number.isFinite(commissionPerLot) && commissionPerLot >= 0 && commissionPerLot <= 100000;
  const size = instrument && ready && validCommission && !prop?.metrics.warnings.some(w => ['historicalBreach','balanceMismatch'].includes(w)) ? quickTradeSize({ instrument, currency: account.currency, entry: number(entry), stop: number(stop), side,
    balanceMinor: Math.min(account.currentBalanceMinor, prop?.metrics.equityMinor ?? account.currentBalanceMinor, prop?.rules.initialCapitalMinor ?? account.currentBalanceMinor), riskPercent: prop?.rules.maxRiskPercent ?? riskPercent,
    dailyRemainingMinor: prop?.metrics.dailyRemainingMinor, overallRemainingMinor: prop?.metrics.overallRemainingMinor, commissionPerLotMinor: Math.round(commissionPerLot * 100) }) : null;
  // Existing records retain actual size, valuation and expenses; editing must not resize history.
  const lots = initial?.lots ?? size?.lots;
  const selected = signals.find(s => s.id === signalId) ?? (selectedSignal?.id === signalId ? selectedSignal : null);
  const commissionMinor = lots && validCommission ? Math.round(commissionPerLot * 100 * lots) : 0;
  const tp = number(target), en = number(entry), sl = number(stop);
  const hasTarget = target.trim() !== '';
  const validTarget = !hasTarget || (Number.isFinite(tp) && tp > 0 && Number.isFinite(en) && (side === 'buy' ? tp > en : tp < en));
  const rr = hasTarget && validTarget && Number.isFinite(sl) && sl > 0 && Math.abs(en - sl) > 0 ? Math.abs(tp - en) / Math.abs(en - sl) : null;
  let targetProfit: number | null = null;
  let payload: ManualLedgerInput | null = null;
  let pnl: number | null = null;
  try {
    if (instrument && lots && validCommission && validTarget && number(entry) > 0 && number(close) > 0 && number(stop) > 0 && (side === 'buy' ? number(stop) < number(entry) : number(stop) > number(entry))) {
      const rate = instrument.quoteCurrency === account.currency ? 1 : instrument.assetClass === 'forex' && instrument.symbol.startsWith(account.currency) ? 1 / number(close) : NaN;
      payload = { ...(initial ?? {}), id, expectedUpdatedAt: initial?.expectedUpdatedAt ?? null, accountId: account.id, instrumentId, side, status: 'closed', entry: number(entry), price: number(close), stopLoss: number(stop), takeProfit: hasTarget ? tp : null, lots,
        method: initial?.method ?? 'contract', contractSize: initial?.contractSize ?? instrument.contractSize!, tickSize: initial?.tickSize ?? 1, tickValue: initial?.tickValue ?? 1, profitCurrency: initial?.profitCurrency ?? instrument.quoteCurrency, conversionRate: initial?.conversionRate ?? rate,
        commissionMinor, feesMinor: initial?.feesMinor ?? 0, swapMinor: initial?.swapMinor ?? 0, grossOverrideMinor: initial?.grossOverrideMinor ?? null,
        openedAt: new Date(opened).toISOString(), valuedAt: new Date(closed).toISOString(), notes: initial?.notes ?? '', signalId: signalId || null, strategyId: signalId ? selected?.event.strategyId ?? initial?.strategyId ?? null : initial?.strategyId ?? null, pipSize: initial?.pipSize ?? instrument.pipSize ?? undefined };
      pnl = calculateManualResult({ ...payload, accountCurrency: account.currency }).netMinor;
      if (hasTarget) { const tpRate = payload.profitCurrency === account.currency ? 1 : 1 / tp; targetProfit = calculateManualResult({ ...payload, price: tp, conversionRate: initial?.conversionRate ?? tpRate, grossOverrideMinor: null, accountCurrency: account.currency }).netMinor; }
    }
  } catch { payload = null; }
  const validTime = Number.isFinite(Date.parse(opened)) && Date.parse(closed) >= Date.parse(opened);
  function chooseSignal(value: string) {
    setSignalId(value); const signal = signals.find(s => s.id === value); if (!signal) return;
    setInstrumentId(instruments.find(i => i.symbol === signal.symbol)?.id ?? '');
    setSide(signal.event.zone?.direction ?? 'buy'); setEntry(String(signal.event.entry ?? '')); setStop(String(signal.event.stopLoss ?? '')); setTarget(String(signal.event.takeProfit ?? ''));
  }
  async function save(event: FormEvent) {
    event.preventDefault(); if (busy || !payload || !validTime || (!initial && !size)) return;
    setBusy(true); setError('');
    if (!initial) { try { localStorage.setItem(commissionKey, commission.trim()); } catch { /* optional convenience only */ } }
    try { const r = await window.desktop.invoke('ledger:save', payload); if (!r.ok) { setError(r.error); return; } onClose(); await onSaved(); }
    catch { setError(t('quickTrade.failed')); } finally { setBusy(false); }
  }
  const field = (label: string, value: string, setter: (value: string) => void, date = false) => <label className="space-y-2 text-xs text-muted"><span>{t(label === 'stopLoss' ? 'quickTrade.stop' : label === 'valuedAt' ? 'quickTrade.closedAt' : `manualLedger.${label}`)}</span><Input required aria-label={t(label === 'stopLoss' ? 'quickTrade.stop' : label === 'valuedAt' ? 'quickTrade.closedAt' : `manualLedger.${label}`)} type={date ? 'datetime-local' : 'text'} step={date ? 'any' : undefined} inputMode={date ? undefined : 'decimal'} value={value} onChange={e => setter(e.target.value)} /></label>;
  const money = (v: number) => `${(v / 100).toFixed(2)} ${account.currency}`;
  return <Modal title={t('quickTrade.title')} busy={busy} onClose={onClose} testId="quick-trade-form"><form onSubmit={e => void save(e)} className="space-y-4">
    <div className="flex justify-between text-sm"><b>{account.name}</b><span className="text-muted">{t('manualLedger.closed')}</span></div>
    {!ready && !error && <p role="status">{t('quickTrade.loading')}</p>}
    <label className="block space-y-2 text-xs text-muted"><span>{t('quickTrade.latest')}</span><Select aria-label={t('quickTrade.latest')} value={signalId} onChange={e => chooseSignal(e.target.value)}><option value="">{t('quickTrade.manual')}</option>{signals.slice(0, 30).map(s => <option key={s.id} value={s.id}>{s.symbol} · {s.event.zone?.direction.toUpperCase()} · {new Date(s.event.time * 1000).toLocaleString()}</option>)}</Select></label>
    <div className="grid grid-cols-2 gap-4">
      <label className="space-y-2 text-xs text-muted"><span>{t('manualLedger.instrument')}</span><Select required disabled={!!initial} aria-label={t('manualLedger.instrument')} value={instrumentId} onChange={e => { setInstrumentId(e.target.value); setSignalId(''); }}><option value="">—</option>{instruments.map(i => <option key={i.id} value={i.id}>{i.symbol}</option>)}</Select></label>
      <label className="space-y-2 text-xs text-muted"><span>{t('manualLedger.side')}</span><Select aria-label={t('manualLedger.side')} value={side} onChange={e => setSide(e.target.value as 'buy' | 'sell')}><option value="buy">BUY</option><option value="sell">SELL</option></Select></label>
      {field('entryPrice', entry, setEntry)}
      <label className="space-y-2 text-xs text-muted"><span className="flex items-center justify-between gap-2">{t('manualLedger.exitPrice')}<span className="flex gap-1">{hasTarget && validTarget && <button type="button" className="rounded border border-line px-1.5 text-[10px] text-profit" onClick={() => setClose(target)}>TP</button>}{sl > 0 && <button type="button" className="rounded border border-line px-1.5 text-[10px] text-loss" onClick={() => setClose(stop)}>SL</button>}</span></span><Input required aria-label={t('manualLedger.exitPrice')} type="text" inputMode="decimal" value={close} onChange={e => setClose(e.target.value)} /></label>
      {field('stopLoss', stop, setStop)}
      <label className="space-y-2 text-xs text-muted"><span>{t('quickTrade.takeProfit')}</span><Input aria-label={t('quickTrade.takeProfit')} type="text" inputMode="decimal" value={target} placeholder={t('quickTrade.optional')} onChange={e => setTarget(e.target.value)} /></label>
      <label className="space-y-2 text-xs text-muted"><span>{t('quickTrade.commission')} · {account.currency}</span><Input aria-label={t('quickTrade.commission')} type="text" inputMode="decimal" value={commission} placeholder="0" onChange={e => setCommission(e.target.value)} /></label>
      <label className="space-y-2 text-xs text-muted"><span>{t('quickTrade.auto')}</span><Input aria-label={t('quickTrade.auto')} readOnly value={lots ?? '—'} title={t('quickTrade.estimate')} /></label>
      {field('openedAt', opened, setOpened, true)}{field('valuedAt', closed, setClosed, true)}
    </div>
    <div className="flex flex-wrap gap-4 text-xs" title={t('quickTrade.estimate')}>
      {size && !initial && <><span>{t('quickTrade.risk')}: {money(size.riskMinor)}</span><span>{t('quickTrade.margin')}: {money(size.marginMinor)}</span></>}
      {lots && validCommission && <span>{t('quickTrade.commissionTotal')}: {money(commissionMinor)}</span>}
      {rr !== null && <span>R:R 1:{rr.toFixed(2)}</span>}
      {targetProfit !== null && <span className="text-profit">{t('quickTrade.atTarget')}: {money(targetProfit)}</span>}
      {pnl !== null && <span>{t(initial ? 'manualLedger.netMinor' : 'quickTrade.result')}: {money(pnl)}</span>}
    </div>
    {ready && !size && !initial && <p role="status" className="text-xs text-warning">{t('quickTrade.unavailable')}</p>}
    {ready && size && !initial && hasOpen && <p role="status" className="text-xs text-muted">{t('quickTrade.openPositions')}</p>}
    {!validTarget && <p role="alert" className="text-xs text-loss">{t('quickTrade.invalidTarget')}</p>}
    {!validCommission && <p role="alert" className="text-xs text-loss">{t('quickTrade.invalidCommission')}</p>}
    {!validTime && <p role="alert" className="text-xs text-loss">{t('quickTrade.invalidTime')}</p>}
    {error && <p role="alert" className="text-xs text-loss">{error}</p>}
    <div className="flex justify-end gap-3"><Button onClick={onClose} disabled={busy}>{t('accounts.cancel')}</Button><Button type="submit" variant="primary" disabled={busy || !ready || !payload || pnl === null || !validTime || (!initial && !size)}>{t('quickTrade.save')}</Button></div>
  </form></Modal>;
}

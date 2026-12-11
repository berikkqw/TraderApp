import { FuturesRiskCalculator } from './FuturesRiskCalculator';
import { Button, Card, Input, Select, Skeleton } from '../../components/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { currencies, type AccountCurrency } from '../../../shared/accounts';
import type { LotCalculatorInput } from '../../../shared/lotCalculator';
import { formatMoneyInput } from '../../domain/accounts';
import { useAccountsStore } from '../../store/accounts';
import { useLotCalculatorStore } from '../../store/lotCalculator';
import { CalculationResult } from './CalculationResult';
import { Field, buttonClass, controlClass } from './Controls';
import { InstrumentSpecsTable } from './InstrumentSpecsTable';
import { useLotCalculator } from './useLotCalculator';

function InstrumentLotCalculator() {
  const { t, i18n } = useTranslation();
  const instrumentsState = useLotCalculatorStore();
  const accounts = useAccountsStore();
  const initialAccount = accounts.snapshot?.accounts.find(item => item.id === accounts.selectedId) ?? accounts.snapshot?.accounts[0];
  const [accountChoice, setAccountChoice] = useState(initialAccount?.id ?? 'manual');
  const choiceInitialized = useRef(accounts.status === 'ready');
  const [manualBalance, setManualBalance] = useState('');
  const [manualCurrency, setManualCurrency] = useState<AccountCurrency>('USD');
  const [riskMode, setRiskMode] = useState<'percent' | 'amount'>('percent');
  const [riskPercent, setRiskPercent] = useState('1');
  const [riskAmount, setRiskAmount] = useState('');
  const [instrumentId, setInstrumentId] = useState('');
  const [entry, setEntry] = useState('');
  const [stopLoss, setStopLoss] = useState('');
  const [takeProfit, setTakeProfit] = useState('');
  const [direction, setDirection] = useState<'auto' | 'buy' | 'sell'>('auto');
  const [conversion, setConversion] = useState({ pair: '', value: '' });

  useEffect(() => {
    void useLotCalculatorStore.getState().load();
    void useAccountsStore.getState().load();
  }, []);
  useEffect(() => {
    if (!choiceInitialized.current && accounts.status === 'ready') {
      const first = accounts.snapshot?.accounts.find(item => item.id === accounts.selectedId) ?? accounts.snapshot?.accounts[0];
      setAccountChoice(first?.id ?? 'manual'); choiceInitialized.current = true;
    }
  }, [accounts.status, accounts.snapshot, accounts.selectedId]);
  useEffect(() => {
    if (!instrumentId && instrumentsState.instruments.length) {
      const preferred = instrumentsState.instruments.find(item => item.symbol === 'EURUSD') ?? instrumentsState.instruments.find(item => item.specificationStatus !== 'unavailable') ?? instrumentsState.instruments[0];
      setInstrumentId(preferred.id);
    }
  }, [instrumentId, instrumentsState.instruments]);

  const account = accounts.snapshot?.accounts.find(item => item.id === accountChoice);
  const instrument = instrumentsState.instruments.find(item => item.id === instrumentId);
  const balanceMinor = account ? account.source === 'mt5' ? account.brokerBalanceMinor ?? account.currentBalanceMinor : account.currentBalanceMinor : null;
  const balance = accountChoice === 'manual' ? manualBalance : balanceMinor === null ? '' : formatMoneyInput(balanceMinor);
  const currency = accountChoice === 'manual' ? manualCurrency : account?.currency ?? manualCurrency;
  const conversionPair = `${instrument?.pipValueCurrency ?? ''}/${currency}`;
  const needsConversion = Boolean(instrument && instrument.pipValueCurrency !== currency);
  // Tag the entered rate with its currency pair so switching currencies cannot reuse a stale rate.
  const conversionRate = conversion.pair === conversionPair ? conversion.value : '';
  useEffect(() => { setConversion({ pair: conversionPair, value: '' }); }, [conversionPair]);
  const input = useMemo<LotCalculatorInput | null>(() => instrument ? {
    balance, accountCurrency: currency, risk: { mode: riskMode, value: riskMode === 'percent' ? riskPercent : riskAmount },
    instrument, entry, stopLoss, takeProfit, direction,
    ...(needsConversion ? { conversionRate } : {}),
  } : null, [instrument, balance, currency, riskMode, riskPercent, riskAmount, entry, stopLoss, takeProfit, direction, needsConversion, conversionRate]);
  const result = useLotCalculator(input);
  const started = entry.trim() !== '' || stopLoss.trim() !== '' || takeProfit.trim() !== '';
  const errors = started && result && !result.ok ? result.errors : [];
  const invalid = (field: string) => errors.some(error => error.field === field);
  function chooseAccount(value: string) {
    choiceInitialized.current = true;
    if (value === 'manual' && account) {
      setManualCurrency(account.currency);
      if (balanceMinor !== null) setManualBalance(formatMoneyInput(balanceMinor));
    }
    setAccountChoice(value);
  }

  return <section className="mt-7 space-y-6" data-testid="lot-calculator-page" aria-label={t('navigation.lotCalculator')}>
    {instrumentsState.status === 'loading' && <div role="status" className="space-y-3"><span className="sr-only">{t('lotCalculator.loading')}</span><Skeleton className="!h-5 !w-44" /><Skeleton className="!h-24" /></div>}
    {instrumentsState.status === 'error' && <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-loss/20 bg-loss/5 p-4 text-sm text-loss"><span>{t('lotCalculator.loadError')}</span><Button type="button" onClick={() => void instrumentsState.load()} className={buttonClass}>{t('lotCalculator.retry')}</Button></div>}
    <div className="grid items-start gap-5 lg:grid-cols-2">
      <Card variant="hud" className="rounded-2xl border border-line bg-panel" aria-labelledby="lot-inputs-title">
        <div className="border-b border-line px-5 py-5"><h2 id="lot-inputs-title" className="text-sm font-semibold">{t('lotCalculator.inputsTitle')}</h2></div>
        <div className="space-y-5 p-5">
          <Field id="lot-account" label={t('lotCalculator.balanceSource')}><Select id="lot-account" value={accountChoice} onChange={event => chooseAccount(event.target.value)} className={controlClass}><option value="manual">{t('lotCalculator.manualBalance')}</option>{(['real', 'demo'] as const).map(type => <optgroup key={type} label={t(`accounts.${type}Accounts`)}>{accounts.snapshot?.accounts.filter(item => item.type === type).map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}</optgroup>)}</Select></Field>
          {accounts.status === 'error' && <p role="status" className="text-xs leading-5 text-muted">{t('lotCalculator.accountsLoadError')}</p>}
          <div className="grid grid-cols-[minmax(0,1fr)_100px] gap-4">
            <Field id="lot-balance" label={t('lotCalculator.balance')}><Input id="lot-balance" data-testid="lot-balance" inputMode="decimal" value={balance} readOnly={accountChoice !== 'manual'} aria-invalid={invalid('balance')} onChange={event => { choiceInitialized.current = true; setManualBalance(event.target.value); }} className={controlClass} /></Field>
            <Field id="lot-currency" label={t('lotCalculator.currency')}><Select id="lot-currency" value={currency} disabled={accountChoice !== 'manual'} onChange={event => { choiceInitialized.current = true; setManualCurrency(event.target.value as AccountCurrency); }} className={controlClass}>{currencies.map(item => <option key={item}>{item}</option>)}</Select></Field>
          </div>
          {account && <p className={`text-[11px] leading-5 ${account.source === 'mt5' && account.brokerBalanceMinor === null ? 'text-warning' : 'text-muted'}`}>{account.source === 'mt5' ? account.brokerBalanceMinor === null ? t('lotCalculator.missingBrokerBalance') : t('lotCalculator.brokerBalanceNote', { time: account.lastSyncedAt ? new Date(account.lastSyncedAt).toLocaleString(i18n.language) : '—' }) : t('lotCalculator.accountBalanceNote')}</p>}
          <div className="grid grid-cols-2 gap-4">
            <Field id="lot-risk-mode" label={t('lotCalculator.riskMode')}><Select id="lot-risk-mode" value={riskMode} onChange={event => setRiskMode(event.target.value as 'percent' | 'amount')} className={controlClass}><option value="percent">{t('lotCalculator.riskPercentMode')}</option><option value="amount">{t('lotCalculator.riskAmountMode')}</option></Select></Field>
            <Field id="lot-risk" label={riskMode === 'percent' ? t('lotCalculator.riskPercent') : `${t('lotCalculator.riskAmount')} · ${currency}`}><Input id="lot-risk" inputMode="decimal" aria-invalid={invalid('risk')} value={riskMode === 'percent' ? riskPercent : riskAmount} onChange={event => riskMode === 'percent' ? setRiskPercent(event.target.value) : setRiskAmount(event.target.value)} className={controlClass} /></Field>
          </div>
          <div className="border-t border-line pt-5"><Field id="lot-instrument" label={t('lotCalculator.instrument')}><Select id="lot-instrument" value={instrumentId} disabled={!instrumentsState.instruments.length} onChange={event => setInstrumentId(event.target.value)} className={controlClass}>{!instrumentId && <option value="">{t('lotCalculator.selectInstrument')}</option>}{instrumentsState.instruments.map(item => <option key={item.id} value={item.id}>{item.symbol}{item.brokerSymbol && item.brokerSymbol !== item.symbol ? ` · ${item.brokerSymbol}` : ''}</option>)}</Select></Field></div>
          {instrument && <p data-testid="lot-specification-notice" className={`rounded-lg border p-3 text-[11px] leading-5 ${instrument.specificationStatus === 'verified' ? 'border-line text-muted' : 'border-warning/20 bg-warning/5 text-warning'}`}>{t(instrument.specificationStatus === 'unavailable' ? 'lotCalculator.pendingWarning' : instrument.specificationStatus === 'reference' ? 'lotCalculator.referenceWarning' : 'lotCalculator.userSpecsNote')}</p>}
          <Field id="lot-direction" label={t('lotCalculator.direction')}><Select id="lot-direction" value={direction} onChange={event => setDirection(event.target.value as 'auto' | 'buy' | 'sell')} className={controlClass}><option value="auto">{t('lotCalculator.auto')}</option><option value="buy">{t('lotCalculator.buy')}</option><option value="sell">{t('lotCalculator.sell')}</option></Select></Field>
          <Field id="lot-entry" label={t('lotCalculator.entry')}><Input id="lot-entry" inputMode="decimal" value={entry} aria-invalid={invalid('entry')} onChange={event => setEntry(event.target.value)} className={controlClass} /></Field>
          <div className="grid grid-cols-2 gap-4"><Field id="lot-stop-loss" label={t('lotCalculator.stopLoss')}><Input id="lot-stop-loss" inputMode="decimal" value={stopLoss} aria-invalid={invalid('stopLoss')} onChange={event => setStopLoss(event.target.value)} className={controlClass} /></Field><Field id="lot-take-profit" label={t('lotCalculator.takeProfit')}><Input id="lot-take-profit" inputMode="decimal" value={takeProfit} aria-invalid={invalid('takeProfit')} onChange={event => setTakeProfit(event.target.value)} className={controlClass} /></Field></div>
          {needsConversion && instrument ? <Field id="lot-conversion-rate" label={t('lotCalculator.conversionRate')} hint={t('lotCalculator.conversionHint')}><p className="mt-2 text-xs text-accent">{t('lotCalculator.conversionEquation', { from: instrument.pipValueCurrency, to: currency })}</p><Input id="lot-conversion-rate" aria-describedby="lot-conversion-rate-hint" aria-invalid={invalid('conversionRate')} inputMode="decimal" value={conversionRate} onChange={event => setConversion({ pair: conversionPair, value: event.target.value })} className={controlClass} /></Field> : instrument && <p className="text-[11px] leading-5 text-muted">{t('lotCalculator.sameCurrency')}</p>}
          {errors.length > 0 && <ul data-testid="lot-validation-errors" className="space-y-2 rounded-lg border border-loss/20 bg-loss/5 p-3 text-xs leading-5 text-loss" role="alert">{errors.map(error => <li key={`${error.field}-${error.code}`}>{t(`lotCalculator.errors.${error.code}`)}</li>)}</ul>}
        </div>
      </Card>
      <CalculationResult input={input} result={result} />
    </div>
    {instrumentsState.instruments.length > 0 && <InstrumentSpecsTable />}
  </section>;
}

export function LotCalculatorPage() {
  const [mode,setMode]=useState('lot');
  const {t}=useTranslation();
  return <div className="space-y-4"><div className="flex gap-2" role="tablist" aria-label={t('navigation.lotCalculator')}><Button role="tab" aria-selected={mode==='lot'} onClick={()=>setMode('lot')}>{t('navigation.lotCalculator')}</Button><Button role="tab" data-testid="futures-risk-tab" aria-selected={mode==='futures'} onClick={()=>setMode('futures')}>USD-M Futures</Button></div><div role="tabpanel">{mode==='lot'?<InstrumentLotCalculator/>:<Card className="mx-auto max-w-2xl p-5"><FuturesRiskCalculator/></Card>}</div></div>;
}

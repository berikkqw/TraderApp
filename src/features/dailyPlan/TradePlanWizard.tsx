import { TradeReminders } from '../accounts/TradeReminders';
import { Button, Checkbox, Input, Select, Textarea } from '../../components/ui';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountSummary } from '../../../shared/accounts';
import type { Instrument } from '../../../shared/instruments';
import { strategyRuleText, strategyText, type StrategySummary } from '../../../shared/strategies';
import type { Direction, PlanningSnapshot, ScreenshotAttachment, ValidationCode } from '../../../shared/tradePlans';
import { validateTradePlan } from '../../domain/tradeValidation';
import { formatAmount, formatDecimal } from '../lotCalculator/format';
import { useLotCalculator } from '../lotCalculator/useLotCalculator';
import { Modal } from '../accounts/Modal';
import { ErrorNotice, Field, decimal, inputClass, primaryClass, secondaryClass, today, usePlanningAction, useStrategy } from './common';

export function TradePlanWizard({ account, instruments, strategies, snapshot, date, onClose, onSaved }: { account: AccountSummary; instruments: Instrument[]; strategies: StrategySummary[]; snapshot: PlanningSnapshot; date: string; onClose(): void; onSaved(): Promise<void> }) {
  const { t, i18n } = useTranslation(); const language = i18n.language === 'en' ? 'en' : i18n.language === 'kk' ? 'kk' : 'ru';
  const [step, setStep] = useState(0);
  const [instrumentId, setInstrumentId] = useState(instruments.find(item => item.symbol === 'EURUSD')?.id ?? instruments[0]?.id ?? '');
  const [strategyId, setStrategyId] = useState(''); const { strategy, failed } = useStrategy(strategyId);
  const [side, setSide] = useState<Direction>('buy'); const [checked, setChecked] = useState<string[]>([]);
  const [setup, setSetup] = useState(''); const [screenshot, setScreenshot] = useState<ScreenshotAttachment | null>(null);
  const [entry, setEntry] = useState(''); const [sl, setSl] = useState(''); const [tp, setTp] = useState('');
  const [risk, setRisk] = useState(String(Math.min(1, snapshot.settings.maxRiskPercent))); const [conversion, setConversion] = useState('');
  const action = usePlanningAction(); const instrument = instruments.find(item => item.id === instrumentId);
  const brokerBalance = account.source === 'mt5' && account.brokerBalanceMinor !== null;
  const balanceMinor = brokerBalance ? account.brokerBalanceMinor! : account.currentBalanceMinor;
  const differentCurrency = Boolean(instrument && instrument.pipValueCurrency !== account.currency);
  const calculatorInput = useMemo(() => instrument ? ({ balance: balanceMinor / 100, accountCurrency: account.currency, risk: { mode: 'percent' as const, value: risk.replace(',', '.') }, instrument, entry: entry.replace(',', '.'), stopLoss: sl.replace(',', '.'), takeProfit: tp.replace(',', '.'), direction: side, conversionRate: differentCurrency ? conversion.replace(',', '.') : undefined }) : null, [instrument, balanceMinor, account.currency, risk, entry, sl, tp, side, differentCurrency, conversion]);
  const result = useLotCalculator(calculatorInput); const calculation = result?.ok ? result.value : null;
  const validation = validateTradePlan({ requiredRuleIds: strategy?.rules.filter(rule => rule.required).map(rule => rule.id) ?? [], checkedRuleIds: checked, setup, hasScreenshot: Boolean(screenshot), calculation, riskPercent: decimal(risk), settings: snapshot.settings, dailyPlan: date === today() ? snapshot.dailyPlan : null, tradesToday: snapshot.discipline.tradesToday, realizedPnlMinor: snapshot.discipline.realizedPnlMinor });
  const blocked = validation.length > 0 || !strategy || !instrument;
  function next() {
    let issues: ValidationCode[] = [];
    if (step === 0 && (!strategy || !instrument || strategy.rules.some(rule => rule.required && !checked.includes(rule.id)))) issues = ['REQUIRED_RULES'];
    if (step === 1) issues = [...(!setup.trim() ? ['SETUP_REQUIRED' as const] : []), ...(!screenshot ? ['SCREENSHOT_REQUIRED' as const] : [])];
    if (step === 2 && !calculation) issues = ['CALCULATION_INVALID'];
    if (issues.length) { action.setFailure({ error: 'PLAN_BLOCKED', issues }); return; }
    action.setFailure(null); setStep(step + 1);
  }
  async function upload() { const result = await action.run('planning:upload-screenshot', undefined); if (result?.ok && result.value) setScreenshot(result.value); }
  async function save() {
    if (blocked || !screenshot) return;
    const saved = await action.run('planning:create', { accountId: account.id, instrumentId, strategyId, side, checkedRuleIds: checked, setup, screenshotId: screenshot.id, entry: decimal(entry), stopLoss: decimal(sl), takeProfit: decimal(tp), riskPercent: decimal(risk), ...(differentCurrency ? { conversionRate: decimal(conversion) } : {}) });
    if (saved?.ok) { onClose(); await onSaved(); }
  }
  return <Modal title={t('dailyPlan.newTradePlan')} onClose={onClose} busy={action.busy} testId="trade-plan-wizard">
    <TradeReminders/>
    <ol className="prism-stepper mb-6 grid grid-cols-4 gap-2" aria-label={t('dailyPlan.wizardSteps')}>{['selection', 'setup', 'risk', 'validation'].map((name, index) => <li key={name} aria-current={step === index ? 'step' : undefined} className={`rounded-lg border p-2 text-center text-xs ${step === index ? 'border-accent bg-accent/10 text-accent' : step > index ? 'border-profit/30 bg-profit/5 text-profit' : 'border-line text-muted'}`}><span className="mx-auto mb-2 flex size-7 items-center justify-center rounded-full border border-current font-mono font-semibold">{step > index ? '✓' : String.fromCharCode(65 + index)}</span>{t(`dailyPlan.steps.${name}`)}</li>)}</ol>
    <fieldset disabled={action.busy} className="space-y-4">
      {step === 0 && <>
        <Field id="plan-account" label={t('dailyPlan.account')} hint={t('dailyPlan.accountScope')}><Select id="plan-account" className={inputClass} value={account.id} disabled><option value={account.id}>{account.name} · {account.currency}</option></Select></Field>
        <div className="grid grid-cols-2 gap-4"><Field id="plan-instrument" label={t('dailyPlan.instrument')}><Select id="plan-instrument" value={instrumentId} onChange={event => { setInstrumentId(event.target.value); setConversion(''); }} className={inputClass}>{instruments.map(item => <option value={item.id} key={item.id}>{item.symbol}</option>)}</Select></Field><Field id="plan-side" label={t('dailyPlan.side')}><Select id="plan-side" value={side} onChange={event => setSide(event.target.value as Direction)} className={inputClass}><option value="buy">{t('dailyPlan.buy')}</option><option value="sell">{t('dailyPlan.sell')}</option></Select></Field></div>
        <Field id="plan-strategy" label={t('dailyPlan.strategy')}><Select id="plan-strategy" value={strategyId} onChange={event => { setStrategyId(event.target.value); setChecked([]); }} className={inputClass}><option value="">{t('dailyPlan.chooseStrategy')}</option>{strategies.map(item => <option value={item.id} key={item.id}>{strategyText(item, language).name}</option>)}</Select></Field>
        {failed && <p role="alert" className="text-sm text-loss">{t('dailyPlan.errors.STRATEGY_NOT_FOUND')}</p>}
        {strategyId && !strategy && !failed && <p role="status" className="text-sm text-muted">{t('dailyPlan.loading')}</p>}
        {strategy && <fieldset className="space-y-3"><legend className="mb-3 text-sm text-muted">{t('dailyPlan.preTradeChecks')}</legend>{strategy.rules.map(rule => <label key={rule.id} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors ${checked.includes(rule.id) ? 'border-accent/35 bg-accent/5' : 'border-line bg-canvas/30'}`}><Checkbox type="checkbox" data-testid={`plan-check-${rule.id}`} checked={checked.includes(rule.id)} onChange={event => setChecked(event.target.checked ? [...checked, rule.id] : checked.filter(id => id !== rule.id))} className="mt-1 accent-accent" /><span>{strategyRuleText(rule, language)}{rule.required && <span className="ml-2 text-xs text-accent">{t('dailyPlan.required')}</span>}</span></label>)}{!strategy.rules.length && <p className="text-sm text-muted">{t('dailyPlan.noRules')}</p>}</fieldset>}
      </>}
      {step === 1 && <>
        <Field id="plan-setup" label={t('dailyPlan.setup')} hint={t('dailyPlan.setupHint')}><Textarea id="plan-setup" rows={5} maxLength={10000} value={setup} onChange={event => setSetup(event.target.value)} className={inputClass} /></Field>
        <p className="text-sm text-muted">{t('dailyPlan.screenshotHint')}</p><Button type="button" data-testid="plan-upload" onClick={() => void upload()} className={secondaryClass}>{t(screenshot ? 'dailyPlan.replaceScreenshot' : 'dailyPlan.uploadScreenshot')}</Button>
        {screenshot && <img src={screenshot.preview} alt={t('dailyPlan.screenshot')} className="max-h-64 w-full rounded-lg border border-line object-contain" />}
      </>}
      {step === 2 && <>
        <div className="rounded-lg border border-line bg-canvas/50 p-3 text-sm"><p>{t(brokerBalance ? 'dailyPlan.brokerBalance' : 'dailyPlan.ledgerBalance')}: <strong>{formatAmount(balanceMinor / 100, account.currency, language)}</strong></p>{brokerBalance && <p className="mt-1 text-xs text-muted">{t('dailyPlan.snapshotAt')}: {account.lastSyncedAt ? new Date(account.lastSyncedAt).toLocaleString(language) : '—'}</p>}</div>
        {(['entry', 'sl', 'tp', 'risk'] as const).map(key => <Field key={key} id={`plan-${key}`} label={t(`dailyPlan.${key}`)}><Input id={`plan-${key}`} inputMode="decimal" value={{ entry, sl, tp, risk }[key]} onChange={event => ({ entry: setEntry, sl: setSl, tp: setTp, risk: setRisk })[key](event.target.value)} className={inputClass} /></Field>)}
        {differentCurrency && <Field id="plan-conversion" label={`1 ${instrument?.pipValueCurrency ?? '?'} = X ${account.currency}`} hint={t('dailyPlan.conversionHint')}><Input id="plan-conversion" inputMode="decimal" value={conversion} onChange={event => setConversion(event.target.value)} className={inputClass} /></Field>}
        {result && !result.ok && <ul className="space-y-1 text-xs text-warning">{result.errors.map((error, index) => <li key={`${error.code}-${index}`}>{t(error.code === 'INCOMPLETE_SPECS' ? 'dailyPlan.incompleteSpecs' : `lotCalculator.errors.${error.code}`)}</li>)}</ul>}
      </>}
      {(step === 2 || step === 3) && calculation && <div className="rounded-xl border border-accent/25 bg-accent/5 p-4"><dl className="grid grid-cols-2 gap-3 text-sm">{[['lots', formatDecimal(calculation.lotSize, language)], ['actualRisk', formatAmount(calculation.moneyAtRisk, account.currency, language)], ['profit', formatAmount(calculation.potentialProfit, account.currency, language)], ['rr', `1 : ${formatDecimal(calculation.riskRewardRatio, language)}`]].map(([key, value]) => <div key={key}><dt className="text-xs text-muted">{t(`dailyPlan.${key}`)}</dt><dd className="mt-1 font-semibold" data-testid={`plan-${key}`}>{value}</dd></div>)}</dl></div>}
      {(step === 2 || step === 3) && calculation?.canTrade && account.source === 'mt5' && <p className="rounded-lg border border-accent/25 bg-accent/5 p-3 text-sm text-accent" data-testid="plan-mt5-exact-lots">{t('dailyPlan.mt5ExactLots', { lots: String(calculation.lotSize) })}</p>}
      {step === 3 && <>
        <p className="text-sm leading-6 text-muted">{t('dailyPlan.finalHint', { minutes: snapshot.settings.planValidityMinutes })}</p>
        <p className="text-sm">{instrument?.symbol} · {t(`dailyPlan.${side}`)} · {strategy && strategyText(strategy, language).name}</p>
        <p className="text-xs text-muted">{t('dailyPlan.entry')} {entry} · SL {sl} · TP {tp}</p>
        <p className="text-xs leading-5 text-muted">{t('dailyPlan.settingLabels.minRiskReward')}: {snapshot.settings.minRiskReward} · {t('dailyPlan.settingLabels.maxRiskPercent')}: {snapshot.settings.maxRiskPercent}%</p>
        <ul data-testid="plan-validation" className="space-y-2 text-sm">{validation.length ? validation.map(issue => <li key={issue} className="rounded-lg border border-loss/20 bg-loss/10 px-3 py-2 text-loss">× {t(`dailyPlan.validation.${issue}`)}</li>) : <li className="text-accent">✓ {t('dailyPlan.validationPassed')}</li>}</ul>
        {account.source === 'mt5' && <p className="rounded-lg border border-warning/20 p-3 text-xs leading-5 text-warning">{t('dailyPlan.brokerHint')}</p>}
      </>}
    </fieldset>
    <ErrorNotice failure={action.failure} />
    <div className="mt-6 flex justify-between gap-3"><Button type="button" data-testid="plan-back" disabled={action.busy} onClick={() => { if (step === 0) onClose(); else { action.setFailure(null); setStep(step - 1); } }} className={secondaryClass}>{t(step === 0 ? 'dailyPlan.cancel' : 'dailyPlan.back')}</Button>{step < 3 ? <Button variant="primary" type="button" disabled={action.busy} data-testid="plan-next" onClick={next} className={primaryClass}>{t('dailyPlan.next')}</Button> : <Button variant="primary" type="button" disabled={action.busy || blocked} data-testid="plan-save" onClick={() => void save()} className={primaryClass}>{t(action.busy ? 'dailyPlan.saving' : 'dailyPlan.saveTradePlan')}</Button>}</div>
  </Modal>;
}

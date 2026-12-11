import { Button, Checkbox, Input, Select, Textarea } from '../../components/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { AccountSummary } from '../../../shared/accounts';
import type { Instrument } from '../../../shared/instruments';
import { strategyText, type StrategySummary } from '../../../shared/strategies';
import type { DailyPlan, DailyPlanInput, InstrumentBias } from '../../../shared/tradePlans';
import { formatMoneyInput, parseMoneyInput } from '../../domain/accounts';
import { ErrorNotice, Field, inputClass, primaryClass, usePlanningAction } from './common';
import { DailyNewsPicker } from './DailyNewsPicker';

export function DailyEditor({ account, date, plan, instruments, strategies, onSaved }: { account: AccountSummary; date: string; plan: DailyPlan | null; instruments: Instrument[]; strategies: StrategySummary[]; onSaved(): Promise<void> }) {
  const { t, i18n } = useTranslation(); const language = i18n.language === 'en' ? 'en' : i18n.language === 'kk' ? 'kk' : 'ru';
  const [biases, setBiases] = useState<InstrumentBias[]>(plan?.biases ?? []);
  const [maxTrades, setMaxTrades] = useState(String(plan?.maxTrades ?? 3));
  const [maxLoss, setMaxLoss] = useState(formatMoneyInput(plan?.maxLossMinor ?? 0));
  const [strategyIds, setStrategyIds] = useState(plan?.strategyIds ?? []);
  const [news, setNews] = useState(plan?.news.filter(item => !item.eventId).map(item => item.text).join('\n') ?? '');
  const [linkedNews, setLinkedNews] = useState<DailyPlanInput['news']>(plan?.news.filter(item => item.eventId) ?? []);
  const [notes, setNotes] = useState(plan?.notes ?? '');
  const [saved, setSaved] = useState(false); const action = usePlanningAction();
  function updateBias(instrumentId: string, patch: Partial<InstrumentBias>) {
    const item = biases.find(value => value.instrumentId === instrumentId) ?? { instrumentId, bias: 'neutral' as const, keyLevels: '' };
    setBiases([...biases.filter(value => value.instrumentId !== instrumentId), { ...item, ...patch }]); setSaved(false);
  }
  async function submit(event: FormEvent) {
    event.preventDefault(); let maxLossMinor: number;
    try { maxLossMinor = parseMoneyInput(maxLoss.replace(',', '.')); } catch { action.setFailure({ error: 'VALIDATION_ERROR' }); return; }
    const input: DailyPlanInput = { accountId: account.id, date, biases, maxTrades: Number(maxTrades), maxLossMinor, strategyIds, news: [...news.split('\n').map(text => text.trim()).filter(Boolean).map(text => ({ text, eventId: null })), ...linkedNews], notes };
    const result = await action.run('planning:save-daily', input);
    if (result?.ok) { setSaved(true); await onSaved(); }
  }
  return <details open={!plan} className="mt-6 rounded-2xl border border-line bg-panel p-5">
    <summary className="cursor-pointer text-sm font-semibold">{t('dailyPlan.dailyEditor')} <span className="ml-2 text-xs font-normal text-muted">{t(plan ? 'dailyPlan.dailySaved' : 'dailyPlan.dailyRequired')}</span></summary>
    <form className="mt-5 space-y-5" data-testid="daily-plan-form" onSubmit={event => void submit(event)} onChange={() => setSaved(false)}>
      <fieldset disabled={action.busy} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2"><Field id="daily-max-trades" label={t('dailyPlan.maxTrades')}><Input id="daily-max-trades" type="number" min="0" max="1000" step="1" required value={maxTrades} onChange={event => setMaxTrades(event.target.value)} className={inputClass} /></Field><Field id="daily-max-loss" label={`${t('dailyPlan.maxLoss')} (${account.currency})`} hint={t('dailyPlan.maxLossHint')}><Input id="daily-max-loss" inputMode="decimal" required value={maxLoss} onChange={event => setMaxLoss(event.target.value)} className={inputClass} /></Field></div>
        <fieldset><legend className="mb-3 text-sm text-muted">{t('dailyPlan.biases')}</legend><div className="space-y-3">{instruments.map(instrument => { const value = biases.find(item => item.instrumentId === instrument.id); return <div key={instrument.id} className="grid gap-3 rounded-lg border border-line p-3 sm:grid-cols-[80px_130px_1fr]"><span className="self-center text-sm font-medium">{instrument.symbol}</span><Field id={`daily-bias-${instrument.id}`} label={t('dailyPlan.bias')}><Select id={`daily-bias-${instrument.id}`} value={value?.bias ?? 'neutral'} onChange={event => updateBias(instrument.id, { bias: event.target.value as InstrumentBias['bias'] })} className={inputClass}>{(['neutral', 'bullish', 'bearish'] as const).map(bias => <option key={bias} value={bias}>{t(`dailyPlan.biasOptions.${bias}`)}</option>)}</Select></Field><Field id={`daily-levels-${instrument.id}`} label={t('dailyPlan.keyLevels')}><Input id={`daily-levels-${instrument.id}`} value={value?.keyLevels ?? ''} maxLength={2000} onChange={event => updateBias(instrument.id, { keyLevels: event.target.value })} className={inputClass} /></Field></div>; })}</div></fieldset>
        <fieldset><legend className="mb-3 text-sm text-muted">{t('dailyPlan.strategies')}</legend><div className="flex flex-wrap gap-3">{strategies.map(strategy => <label key={strategy.id} className="flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-sm"><Checkbox type="checkbox" checked={strategyIds.includes(strategy.id)} onChange={event => setStrategyIds(event.target.checked ? [...strategyIds, strategy.id] : strategyIds.filter(id => id !== strategy.id))} className="accent-accent" />{strategyText(strategy, language).name}</label>)}</div></fieldset>
        <Field id="daily-news" label={t('dailyPlan.news')} hint={t('dailyPlan.newsHint')}><Textarea id="daily-news" rows={3} maxLength={20000} value={news} onChange={event => setNews(event.target.value)} className={inputClass} /></Field>
        <DailyNewsPicker date={date} value={linkedNews} onChange={value => { setLinkedNews(value); setSaved(false); }} />
        <Field id="daily-notes" label={t('dailyPlan.notes')}><Textarea id="daily-notes" rows={3} maxLength={10000} value={notes} onChange={event => setNotes(event.target.value)} className={inputClass} /></Field>
      </fieldset><ErrorNotice failure={action.failure} /><div className="flex items-center gap-4"><Button variant="primary" type="submit" data-testid="daily-plan-save" disabled={action.busy} className={primaryClass}>{t(action.busy ? 'dailyPlan.saving' : 'dailyPlan.saveDaily')}</Button>{saved && <span role="status" className="text-sm text-accent">{t('dailyPlan.saved')}</span>}</div>
    </form>
  </details>;
}

import { Button, Input, Select, StatusPill } from '../../components/ui';
import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { emptyArchiveFilters, type ArchiveFilters as Filters, type ArchiveOptions } from '../../../shared/archive';
import { tradeSessions, type TradeSession } from '../../../shared/strategies';
import { Field, inputClass, primaryClass, secondaryClass, utcLabel } from './common';

export function ArchiveFilters({ value, options, offset, busy, compact=false, onApply }: { value: Filters; options: ArchiveOptions; offset: number; busy: boolean; compact?:boolean; onApply(value: Filters): void }) {
  const { t, i18n } = useTranslation(); const [draft, setDraft] = useState(value);
  const activeFilters = [
    [t('archive.account'), options.accounts.find(item => item.id === value.accountId)?.name],
    [t('archive.instrument'), value.symbol],
    [t('archive.strategy'), value.strategyId === '__none__' ? t('archive.noStrategy') : options.strategies.find(item => item.id === value.strategyId)?.name],
    [t('archive.session'), value.session ? t(`archive.sessionValues.${value.session}`) : null],
    [t('archive.result'), value.result ? t(`archive.${value.result}`) : null],
    [t('archive.mistake'), value.mistakeId ? options.mistakes.find(item => item.id === value.mistakeId)?.[i18n.language === 'kk' ? 'nameKk' : 'nameRu'] : null],
    [t('archive.dateFrom'), value.dateFrom], [t('archive.dateTo'), value.dateTo],
  ].filter((item): item is [string, string] => Boolean(item[1]));
  function update<K extends keyof Filters>(key: K, input: Filters[K]) { setDraft({ ...draft, [key]: input }); }
  function submit(event: FormEvent) { event.preventDefault(); onApply(draft); }
  return <details className="rounded-2xl border border-line bg-panel p-5" open={!compact||activeFilters.length>0}>
    <summary className="cursor-pointer text-sm font-semibold">{t('archive.filters')} <span className="ml-2 text-xs font-normal text-muted">{utcLabel(offset)}</span></summary>
    {!!activeFilters.length && <div className="mt-4 flex flex-wrap gap-2" data-testid="archive-filter-chips">{activeFilters.map(([label, text]) => <StatusPill key={label} tone="accent">{label}: {text}</StatusPill>)}</div>}
    <form onSubmit={submit} className="mt-5" data-testid="archive-filters">
      <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field id="archive-account" label={t('archive.account')}><Select id="archive-account" value={draft.accountId ?? ''} onChange={event => update('accountId', event.target.value || null)} className={inputClass}><option value="">{t('archive.all')}</option>{options.accounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.currency}</option>)}</Select></Field>
        <Field id="archive-instrument" label={t('archive.instrument')}><Select id="archive-instrument" value={draft.symbol ?? ''} onChange={event => update('symbol', event.target.value || null)} className={inputClass}><option value="">{t('archive.all')}</option>{options.symbols.map(item => <option key={item} value={item}>{item}</option>)}</Select></Field>
        <Field id="archive-strategy" label={t('archive.strategy')}><Select id="archive-strategy" value={draft.strategyId ?? ''} onChange={event => update('strategyId', event.target.value || null)} className={inputClass}><option value="">{t('archive.all')}</option><option value="__none__">{t('archive.noStrategy')}</option>{options.strategies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</Select></Field>
        <Field id="archive-session" label={t('archive.session')}><Select id="archive-session" value={draft.session ?? ''} onChange={event => update('session', (event.target.value || null) as TradeSession | null)} className={inputClass}><option value="">{t('archive.all')}</option>{tradeSessions.map(item => <option key={item} value={item}>{t(`archive.sessionValues.${item}`)}</option>)}</Select></Field>
        <Field id="archive-date-from" label={t('archive.dateFrom')}><Input id="archive-date-from" type="date" value={draft.dateFrom ?? ''} max={draft.dateTo ?? undefined} onChange={event => update('dateFrom', event.target.value || null)} className={inputClass} /></Field>
        <Field id="archive-date-to" label={t('archive.dateTo')}><Input id="archive-date-to" type="date" value={draft.dateTo ?? ''} min={draft.dateFrom ?? undefined} onChange={event => update('dateTo', event.target.value || null)} className={inputClass} /></Field>
        <Field id="archive-result" label={t('archive.result')}><Select id="archive-result" value={draft.result ?? ''} onChange={event => update('result', (event.target.value || null) as Filters['result'])} className={inputClass}><option value="">{t('archive.all')}</option>{(['win', 'loss', 'breakeven'] as const).map(item => <option key={item} value={item}>{t(`archive.${item}`)}</option>)}</Select></Field>
        <Field id="archive-mistake" label={t('archive.mistake')}><Select id="archive-mistake" value={draft.mistakeId ?? ''} onChange={event => update('mistakeId', event.target.value || null)} className={inputClass}><option value="">{t('archive.all')}</option>{options.mistakes.map(item => <option key={item.id} value={item.id}>{i18n.language === 'kk' ? item.nameKk : item.nameRu}{item.retiredAt ? ` · ${t('archive.retired')}` : ''}</option>)}</Select></Field>
      </fieldset>
      <div className="mt-5 flex gap-3"><Button variant="primary" type="submit" disabled={busy} data-testid="archive-apply" className={primaryClass}>{t('archive.apply')}</Button><Button type="button" disabled={busy} data-testid="archive-reset" onClick={() => { setDraft({ ...emptyArchiveFilters }); onApply({ ...emptyArchiveFilters }); }} className={secondaryClass}>{t('archive.reset')}</Button></div>
    </form>
  </details>;
}

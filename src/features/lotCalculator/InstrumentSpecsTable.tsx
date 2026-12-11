import { Button, Card, DataTable, Input, Select } from '../../components/ui';
import { Fragment, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { currencies } from '../../../shared/accounts';
import type { Instrument, InstrumentSpecUpdate } from '../../../shared/instruments';
import { useLotCalculatorStore } from '../../store/lotCalculator';
import { buttonClass, saveButtonClass } from './Controls';
import { formatDecimal } from './format';

const numericKeys = ['contractSize', 'pipSize', 'pipValue', 'minLot', 'lotStep'] as const;
type NumericKey = typeof numericKeys[number];
type Draft = Record<NumericKey, string> & { pipValueCurrency: Instrument['pipValueCurrency']; expectedUpdatedAt: string };

function InstrumentRow({ instrument }: { instrument: Instrument }) {
  const { t, i18n } = useTranslation();
  const savingId = useLotCalculatorStore(state => state.savingId);
  const save = useLotCalculatorStore(state => state.save);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const editing = draft !== null;
  const inputClass = 'w-24 rounded-md border border-line bg-canvas px-2 py-2 text-xs text-foreground focus:outline-2 focus:outline-accent disabled:opacity-50';
  const number = (value: number | null) => value === null ? '—' : formatDecimal(value, i18n.language);

  function edit() {
    setDraft({
      contractSize: instrument.contractSize?.toString() ?? '', pipSize: instrument.pipSize?.toString() ?? '',
      pipValue: instrument.pipValue?.toString() ?? '', minLot: instrument.minLot?.toString() ?? '',
      lotStep: instrument.lotStep?.toString() ?? '', pipValueCurrency: instrument.pipValueCurrency,
      expectedUpdatedAt: instrument.updatedAt,
    });
    setError(null); setSaved(false);
  }
  async function submit() {
    if (!draft) return;
    const values = Object.fromEntries(numericKeys.map(key => [key, Number(draft[key])])) as Record<NumericKey, number>;
    const limits: Record<NumericKey, [number, number]> = { contractSize: [1e-12, 1e12], pipSize: [1e-12, 1e6], pipValue: [1e-12, 1e12], minLot: [1e-8, 1e6], lotStep: [1e-8, 1e6] };
    if (numericKeys.some(key => !draft[key].trim() || !Number.isFinite(values[key]) || values[key] < limits[key][0] || values[key] > limits[key][1])) { setError('invalidSpecs'); return; }
    const input: InstrumentSpecUpdate = { id: instrument.id, expectedUpdatedAt: draft.expectedUpdatedAt, ...values, pipValueCurrency: draft.pipValueCurrency };
    const failure = await save(input);
    if (failure) { setError(failure === 'INSTRUMENT_CONFLICT' ? 'specsConflict' : failure === 'VALIDATION_ERROR' ? 'invalidSpecs' : 'saveError'); return; }
    setDraft(null); setError(null); setSaved(true);
  }
  function numericCell(key: NumericKey) {
    return <td key={key} className="px-3 py-4 text-right tabular-nums">{draft ? <><label htmlFor={`spec-${instrument.symbol}-${key}`} className="sr-only">{instrument.symbol} · {t(`lotCalculator.${key}`)}</label><Input id={`spec-${instrument.symbol}-${key}`} type="number" step="any" min="0" value={draft[key]} disabled={savingId !== null} onChange={event => { setDraft({ ...draft, [key]: event.target.value }); setError(null); }} className={inputClass} /></> : number(instrument[key])}</td>;
  }
  return <Fragment>
    <tr data-testid={`spec-row-${instrument.symbol}`} className="border-t border-line">
      <th scope="row" className="px-4 py-4 text-left"><span className="block text-xs font-semibold">{instrument.symbol}</span><span className="mt-1 block text-[10px] font-normal text-muted">{instrument.brokerSymbol ?? '—'}</span><span className={`mt-2 inline-block rounded-full px-2 py-1 text-[9px] font-medium ${instrument.specificationStatus === 'unavailable' ? 'bg-warning/10 text-warning' : instrument.specificationStatus === 'reference' ? 'bg-purple/10 text-purple' : 'bg-accent/10 text-accent'}`}>{t(`lotCalculator.statuses.${instrument.specificationStatus}`)}</span></th>
      {numericCell('contractSize')}{numericCell('pipSize')}{numericCell('pipValue')}
      <td className="px-3 py-4 text-center">{draft ? <><label htmlFor={`spec-${instrument.symbol}-currency`} className="sr-only">{instrument.symbol} · {t('lotCalculator.pipValueCurrency')}</label><Select id={`spec-${instrument.symbol}-currency`} value={draft.pipValueCurrency} disabled={savingId !== null} onChange={event => { setDraft({ ...draft, pipValueCurrency: event.target.value as Draft['pipValueCurrency'] }); setError(null); }} className={inputClass}>{currencies.map(currency => <option key={currency}>{currency}</option>)}</Select></> : instrument.pipValueCurrency}</td>
      {numericCell('minLot')}{numericCell('lotStep')}
      <td className="px-4 py-4 text-right"><div className="flex flex-col items-end gap-2">{editing ? <><Button variant="primary" type="button" disabled={savingId !== null} onClick={() => void submit()} className={saveButtonClass}>{t(savingId === instrument.id ? 'lotCalculator.saving' : 'lotCalculator.saveSpecs')}</Button><Button type="button" disabled={savingId !== null} onClick={() => { setDraft(null); setError(null); }} className={buttonClass}>{t('lotCalculator.cancel')}</Button></> : <Button type="button" disabled={savingId !== null} onClick={edit} aria-label={`${t('lotCalculator.edit')} ${instrument.symbol}`} className={buttonClass}>{t('lotCalculator.edit')}</Button>}</div></td>
    </tr>
    {(error || saved || editing) && <tr><td colSpan={8} className="border-b border-line bg-canvas/20 px-4 pb-4">
      {editing && <p className="text-[11px] leading-5 text-muted">{t('lotCalculator.specEditNote', { symbol: instrument.symbol })}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-loss">{t(`lotCalculator.${error}`)}</p>}
      {saved && <p role="status" className="text-xs text-accent">{t('lotCalculator.specsSaved')}</p>}
    </td></tr>}
  </Fragment>;
}

export function InstrumentSpecsTable() {
  const { t } = useTranslation();
  const instruments = useLotCalculatorStore(state => state.instruments);
  return <Card variant="hud" className="overflow-hidden rounded-2xl border border-line bg-panel" aria-labelledby="instrument-specs-title" data-testid="instrument-specs-table">
    <div className="border-b border-line px-5 py-5"><h2 id="instrument-specs-title" className="text-sm font-semibold">{t('lotCalculator.specsTitle')}</h2><p className="mt-2 max-w-3xl text-xs leading-5 text-muted">{t('lotCalculator.specsDescription')}</p></div>
    <div className="overflow-x-auto"><DataTable compact className="w-full min-w-[930px] text-xs"><thead><tr className="text-[10px] text-muted"><th scope="col" className="px-4 py-3 text-left font-medium">{t('lotCalculator.instrument')}</th>{(['contractSize', 'pipSize', 'pipValue', 'pipValueCurrency', 'minLot', 'lotStep'] as const).map(key => <th scope="col" key={key} className="max-w-28 px-3 py-3 text-right font-medium leading-4">{t(`lotCalculator.${key}`)}</th>)}<th scope="col" className="px-4 py-3"><span className="sr-only">{t('accounts.actions')}</span></th></tr></thead><tbody>{instruments.map(instrument => <InstrumentRow key={instrument.id} instrument={instrument} />)}</tbody></DataTable></div>
  </Card>;
}

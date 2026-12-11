import { Button, Card, Input } from '../../components/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { DisciplineSettings as Settings } from '../../../shared/tradePlans';
import { ErrorNotice, Field, decimal, inputClass, primaryClass, secondaryClass, usePlanningAction } from './common';

const keys = ['minRiskReward', 'maxRiskPercent', 'planValidityMinutes', 'entryTolerancePips', 'lotDeviationPercent'] as const;
const ranges = { minRiskReward: [0.01, 1000, 'any'], maxRiskPercent: [0.01, 100, 'any'], planValidityMinutes: [1, 10080, '1'], entryTolerancePips: [0, 1000000, 'any'], lotDeviationPercent: [0, 100, 'any'] } as const;
export function DisciplineSettings() {
  const { t } = useTranslation();
  const [values, setValues] = useState<Record<keyof Settings, string> | null>(null);
  const [saved, setSaved] = useState(false);
  const action = usePlanningAction();
  async function load() {
    const result = await action.run('planning:get-settings', undefined);
    if (result?.ok) setValues(Object.fromEntries(keys.map(key => [key, String(result.value[key])])) as Record<keyof Settings, string>);
  }
  useEffect(() => { void load(); }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (!values) return;
    const result = await action.run('planning:set-settings', Object.fromEntries(keys.map(key => [key, decimal(values[key])])) as unknown as Settings);
    setSaved(Boolean(result?.ok));
  }
  return <Card variant="hud" className="mt-6 rounded-2xl border border-line bg-panel p-7" aria-labelledby="discipline-settings-title" data-testid="discipline-settings">
    <h2 id="discipline-settings-title" className="font-semibold">{t('dailyPlan.disciplineSettings')}</h2>
    <p className="mt-2 text-sm leading-6 text-muted">{t('dailyPlan.settingsHint')}</p>
    <ErrorNotice failure={action.failure} />
    {!values ? <Button type="button" disabled={action.busy} onClick={() => void load()} className={`${secondaryClass} mt-4`}>{t(action.busy ? 'dailyPlan.loading' : 'dailyPlan.retry')}</Button> : <form onSubmit={event => void submit(event)} className="mt-6">
      <fieldset disabled={action.busy} className="grid gap-5 sm:grid-cols-2">
        {keys.map(key => <Field key={key} id={`discipline-${key}`} label={t(`dailyPlan.settingLabels.${key}`)} hint={`${ranges[key][0]}–${ranges[key][1]}`}><Input id={`discipline-${key}`} type="number" min={ranges[key][0]} max={ranges[key][1]} step={ranges[key][2]} required inputMode="decimal" value={values[key]} onChange={event => { setSaved(false); setValues({ ...values, [key]: event.target.value }); }} className={inputClass} /></Field>)}
      </fieldset>
      <Button variant="primary" type="submit" disabled={action.busy} className={`${primaryClass} mt-6`}>{t(action.busy ? 'dailyPlan.saving' : 'dailyPlan.saveSettings')}</Button>
      {saved && <p role="status" className="mt-3 text-sm text-accent">{t('dailyPlan.saved')}</p>}
    </form>}
  </Card>;
}

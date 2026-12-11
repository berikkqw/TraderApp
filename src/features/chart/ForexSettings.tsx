import { Button, Card, Input } from '../../components/ui';
import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { ChartError } from '../../../shared/charts';
import { ChartErrorNotice, buttonClass, controlClass } from './common';

export function ForexSettings() {
  const { t } = useTranslation();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<ChartError | null>(null);
  async function load() {
    setError(null);
    try { const result = await window.desktop.invoke('chart:context', undefined); if (result.ok) setConfigured(result.value.settings.forexApiKeyConfigured); else setError(result.error); }
    catch { setError('CHART_FAILED'); }
  }
  useEffect(() => { void load(); }, []);
  async function save(value: string | null) {
    if (busy) return;
    setBusy(true); setSaved(false); setError(null);
    try {
      const result = await window.desktop.invoke('chart:settings-set', { apiKey: value });
      if (result.ok) { setConfigured(result.value.forexApiKeyConfigured); setApiKey(''); setSaved(true); window.dispatchEvent(new Event('chart-settings-changed')); }
      else setError(result.error);
    } catch { setError('CHART_FAILED'); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) { event.preventDefault(); if (apiKey.trim()) void save(apiKey.trim()); }
  return <Card variant="hud" className="mt-6 rounded-2xl border border-line bg-panel p-7" aria-labelledby="forex-settings-title" data-testid="forex-settings">
    <h2 id="forex-settings-title" className="font-semibold">{t('chart.forexSettings')}</h2>
    <p className="mt-2 text-sm leading-6 text-muted">{t('chart.forexApiHint')}</p>
    <div className="mt-4"><ChartErrorNotice error={error} /></div>
    {configured === null ? <Button type="button" className={buttonClass} onClick={() => void load()}>{t('chart.refresh')}</Button> : <form onSubmit={submit} className="mt-4 space-y-4">
      <p role="status" data-testid="forex-key-status" className="text-xs text-muted">{t(configured ? 'chart.keyStored' : 'chart.keyMissing')}</p>
      <label className="flex max-w-lg flex-col gap-2 text-sm">{t('chart.apiKey')}<Input data-testid="forex-api-key" type="password" autoComplete="off" spellCheck={false} maxLength={2048} value={apiKey} disabled={busy} onChange={event => { setApiKey(event.target.value); setSaved(false); }} className={controlClass} /></label>
      <p className="text-xs leading-5 text-muted">{t('chart.keyHint')}</p>
      <div className="flex flex-wrap gap-2"><Button type="submit" data-testid="forex-key-save" disabled={busy || !apiKey.trim()} className={buttonClass}>{t('chart.saveKey')}</Button><Button type="button" data-testid="forex-key-remove" disabled={busy || !configured} onClick={() => void save(null)} className={buttonClass}>{t('chart.removeKey')}</Button></div>
      {saved && <p role="status" className="text-xs text-accent">{t('chart.saved')}</p>}
    </form>}
  </Card>;
}

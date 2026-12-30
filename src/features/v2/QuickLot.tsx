import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Calculator, ArrowUpRight } from 'lucide-react';
import { lotSize } from '../../domain/simpleLot';
import { useAppStore } from '../../store/app';
import { presets } from './LotPage';

const num = (v: string) => (v.trim() ? Number(v.replace(',', '.')) : NaN);

/** Compact position-size calculator for the overview; the deposit follows the selected account. */
export function QuickLot({ balance }: { balance: number | null }) {
  const { t } = useTranslation();
  const [symbol, setSymbol] = useState('XAUUSD');
  const [v, setV] = useState({ deposit: '', risk: '1', entry: '', stop: '' });
  useEffect(() => { if (balance != null) setV(s => ({ ...s, deposit: String(Math.round(balance) / 100) })); }, [balance]);
  const preset = presets.find(p => p.symbol === symbol) ?? presets[0];
  const r = lotSize({ balance: num(v.deposit), risk: num(v.risk), entry: num(v.entry), stop: num(v.stop), contract: preset.contract, quoteIsUsd: preset.quoteIsUsd, commission: 0 });
  const field = (key: keyof typeof v, label: string) => <label><span>{label}</span>
    <input inputMode="decimal" value={v[key]} onChange={e => setV(s => ({ ...s, [key]: e.target.value }))} /></label>;
  return <section className="v3-quicklot" aria-label={t('navigation.lotCalculator')}>
    <header><Calculator size={16} /><h2>{t('navigation.lotCalculator')}</h2>
      <button type="button" aria-label={t('navigation.lotCalculator')} onClick={() => useAppStore.getState().setPage('lotCalculator')}><ArrowUpRight size={15} /></button></header>
    <div className="v3-quicklot-grid">
      {field('deposit', t('v2.lot.balance'))}{field('risk', t('v2.lot.risk'))}
      <label><span>{t('v2.lot.instrument')}</span>
        <select value={symbol} onChange={e => setSymbol(e.target.value)}>{presets.map(p => <option key={p.symbol} value={p.symbol}>{p.symbol}</option>)}</select></label>
      {field('entry', t('v2.lot.entry'))}{field('stop', t('v2.lot.stop'))}
      <div className="v3-quicklot-result"><span>{t('v2.lot.result')}</span><strong>{r ? r.lots.toFixed(2) : '—'}</strong>
        {r && <small>{r.actualRisk.toFixed(2)} USD</small>}</div>
    </div>
  </section>;
}

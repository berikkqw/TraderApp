import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Input, Select } from '../../components/ui';
import { lotSize } from '../../domain/simpleLot';

type Preset = { symbol: string; contract: number; quoteIsUsd: boolean };
export const presets: Preset[] = [
  { symbol: 'EURUSD', contract: 100000, quoteIsUsd: true }, { symbol: 'GBPUSD', contract: 100000, quoteIsUsd: true },
  { symbol: 'AUDUSD', contract: 100000, quoteIsUsd: true }, { symbol: 'NZDUSD', contract: 100000, quoteIsUsd: true },
  { symbol: 'USDJPY', contract: 100000, quoteIsUsd: false }, { symbol: 'USDCAD', contract: 100000, quoteIsUsd: false },
  { symbol: 'USDCHF', contract: 100000, quoteIsUsd: false }, { symbol: 'XAUUSD', contract: 100, quoteIsUsd: true },
  { symbol: 'XAGUSD', contract: 5000, quoteIsUsd: true }, { symbol: 'US30', contract: 1, quoteIsUsd: true }, { symbol: 'NAS100', contract: 1, quoteIsUsd: true },
];
const num = (v: string) => (v.trim() ? Number(v.replace(',', '.')) : NaN);

export function LotPage() {
  const { t } = useTranslation();
  const [symbol, setSymbol] = useState('EURUSD');
  const [v, setV] = useState({ balance: '1000', risk: '1', entry: '', stop: '', contract: '100000', commission: '0' });
  const preset = presets.find(p => p.symbol === symbol);
  const result = lotSize({ balance: num(v.balance), risk: num(v.risk), entry: num(v.entry), stop: num(v.stop), contract: num(v.contract), quoteIsUsd: preset?.quoteIsUsd ?? true, commission: num(v.commission) || 0 });
  const field = (key: keyof typeof v, label: string) => <label className="block space-y-1.5 text-xs text-muted"><span>{label}</span><Input inputMode="decimal" value={v[key]} onChange={e => setV(s => ({ ...s, [key]: e.target.value }))} /></label>;
  return <section className="mt-6 grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]" data-testid="v2-lot">
    <div className="v2-card grid gap-4 sm:grid-cols-2">
      {field('balance', `${t('v2.lot.balance')} · USD`)}{field('risk', t('v2.lot.risk'))}
      <label className="block space-y-1.5 text-xs text-muted"><span>{t('v2.lot.instrument')}</span>
        <Select value={symbol} onChange={e => { setSymbol(e.target.value); const p = presets.find(x => x.symbol === e.target.value); if (p) setV(s => ({ ...s, contract: String(p.contract) })); }}>
          {presets.map(p => <option key={p.symbol} value={p.symbol}>{p.symbol}</option>)}<option value="custom">{t('v2.lot.custom')}</option>
        </Select></label>
      {field('contract', t('v2.lot.contract'))}{field('entry', t('v2.lot.entry'))}{field('stop', t('v2.lot.stop'))}{field('commission', `${t('v2.lot.commission')} · USD`)}
    </div>
    <div className="v2-card v2-lot-result">
      {result ? <>
        <span>{t('v2.lot.result')}</span><strong>{result.lots.toFixed(2)}</strong>
        <dl><dt>{t('v2.lot.riskMoney')}</dt><dd>{result.actualRisk.toFixed(2)} / {result.riskMoney.toFixed(2)} USD</dd><dt>{t('v2.lot.distance')}</dt><dd>{Number(result.distance.toPrecision(6))}</dd></dl>
      </> : <p className="text-sm text-muted">{t('v2.lot.fill')}</p>}
    </div>
  </section>;
}

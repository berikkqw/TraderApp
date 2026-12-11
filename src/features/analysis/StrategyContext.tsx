import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Layers3 } from 'lucide-react';
import { Button } from '../../components/ui';
import { analysisPriceAreas, recentAnalysisEvents } from '../../domain/analysisContext';
import type { AnalysisOverlay } from '../../domain/strategyAnalyzer';

export function formatAnalysisPrice(price: number, language: string): string {
  return new Intl.NumberFormat(language === 'kk' ? 'kk-KZ' : 'ru-RU', { maximumSignificantDigits: 8 }).format(price);
}

export function StrategyContext({ overlays, closePrice }: { overlays: readonly AnalysisOverlay[]; closePrice: number }) {
  const { t, i18n } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const areas = useMemo(() => analysisPriceAreas(overlays, closePrice, 1000), [overlays, closePrice]);
  const events = useMemo(() => recentAnalysisEvents(overlays, 20), [overlays]);
  const shown = expanded ? areas : areas.slice(0, 4);
  const price = (value: number) => formatAnalysisPrice(value, i18n.language);
  return <section className="mt-5 border-t border-line pt-4" data-testid="analysis-price-context">
    <div className="flex items-center gap-2 text-xs font-semibold"><Layers3 size={14} className="text-accent" /><h4>{t('analysisDesk.evidence')}</h4></div>
    <p className="mt-2 text-[10px] leading-5 text-muted">{t('analysisDesk.evidenceHint')}</p>
    <div className="mt-3 grid grid-cols-3 gap-2" data-testid="pattern-inventory">{[
      ['OB',overlays.filter(o=>o.type==='zone'&&o.active&&o.kind.startsWith('order_block_')).length],
      ['FVG',overlays.filter(o=>o.type==='zone'&&o.active&&o.kind.startsWith('fvg_')).length],
      ['IFVG',overlays.filter(o=>o.type==='zone'&&o.active&&o.kind.startsWith('ifvg_')).length],
      ['BSL / SSL',overlays.filter(o=>o.type==='level'&&o.active&&['buy_side_liquidity','sell_side_liquidity','equal_highs','equal_lows','internal_liquidity_high','internal_liquidity_low'].includes(o.kind)).length],
      ['BOS',overlays.filter(o=>o.type==='marker'&&o.kind==='bos').length],
      ['CHoCH',overlays.filter(o=>o.type==='marker'&&o.kind==='choch').length],
    ].map(([name,count])=><div key={name} className="rounded-lg border border-line p-2 text-[10px]"><strong>{name}</strong><span className="block text-muted">{count} · {t(name==='BOS'||name==='CHoCh'?'analysisDesk.detectedEvents':'analysisDesk.activeAreas')}</span></div>)}</div>
    {shown.length ? <ul className="mt-3 space-y-2">{shown.map(area => <li key={area.id} className="rounded-lg border border-line bg-canvas/40 px-3 py-2.5" data-testid="analysis-price-area" data-analysis-kind={area.kind}>
      <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-[11px] font-medium">{t(`analysisDesk.kinds.${area.kind}`, { defaultValue: area.kind })}</span><span className="font-mono text-[11px] text-foreground">{price(area.low)}{area.low !== area.high && ` — ${price(area.high)}`}</span></div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]"><span className={area.relation === 'inside' || area.relation === 'at' ? 'text-accent' : 'text-muted'}>{t(`analysisDesk.${area.low === area.high && (area.relation === 'below' || area.relation === 'above') ? 'levelRelation' : 'relation'}.${area.relation}`)}</span>{area.touches !== null && <span className="text-muted">{t('analysisDesk.touches', { count: area.touches })}</span>}</div>
    </li>)}</ul> : <p className="mt-3 text-xs leading-5 text-muted" data-testid="analysis-no-areas">{t('analysisDesk.noAreas')}</p>}
    {areas.length > 4 && <Button variant="ghost" className="mt-2 !px-0 !text-[10px]" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{t('analysisDesk.zonesToggle')} · {areas.length} {expanded ? '−' : '+'}</Button>}
    {events.length > 0 && <details className="mt-4 rounded-lg border border-line p-3" data-testid="analysis-events"><summary className="cursor-pointer text-[11px] text-muted">{t('analysisDesk.latestEvents')}</summary><p className="mt-2 text-[10px] leading-5 text-muted">{t('analysisDesk.eventHint')}</p><ul className="mt-2 space-y-3">{events.map(event => <li key={event.id} data-testid="analysis-event" data-analysis-kind={event.kind} className="text-[10px]"><div className="flex items-start justify-between gap-3"><span>{t(`analysisDesk.kinds.${event.kind}`, { defaultValue: event.kind })}</span><span className="shrink-0 font-mono">{price(event.price)}</span></div><p className="mt-1 font-mono text-[9px] text-muted">{new Date(event.detectedAt * 1000).toISOString().replace('T', ' ').replace('.000Z', ' UTC')}</p></li>)}</ul></details>}
  </section>;
}

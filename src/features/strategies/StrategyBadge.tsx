import { Layers, Crosshair, Waves, TrendingUp } from 'lucide-react';
import { strategyText, type StrategySummary } from '../../../shared/strategies';
import type { Language } from '../../../shared/settings';
export function shortStrategyName(strategy: StrategySummary, language: Language) {
  if (strategy.templateKey && ['smc','ict','ict2','snr'].includes(strategy.templateKey)) return strategy.templateKey.toUpperCase();
  if (strategy.templateKey === 'trend') return 'TREND';
  return strategyText(strategy, language).name;
}
export function StrategyBadge({strategy}: {strategy: StrategySummary}) {
  const Icon = strategy.templateKey === 'smc' ? Layers : strategy.templateKey === 'ict' ? Crosshair : strategy.templateKey === 'snr' ? Waves : TrendingUp;
  return <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent"><Icon size={18}/></span>;
}

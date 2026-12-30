import { useAppStore } from '../store/app';
import { Card } from '../components/ui';
const texts = {
  kk: { title: 'Әзірлеуші', open: 'GitHub профилін ашу', charts: 'График кітапханасы: Lightweight Charts™ © TradingView, Inc. Бағалар MT5-тен алынады.' },
  ru: { title: 'Разработчик', open: 'Открыть профиль GitHub', charts: 'Библиотека графиков: Lightweight Charts™ © TradingView, Inc. Котировки берутся из MT5.' },
  en: { title: 'Developer', open: 'Open GitHub profile', charts: 'Chart library: Lightweight Charts™ © TradingView, Inc. Prices come from MT5.' },
};
/** Who made the app, plus the notice the chart library's licence asks for. */
export function DeveloperCard() {
  const text = texts[useAppStore(s => s.settings?.language ?? 'ru')];
  return <Card className="mt-6 p-6" data-testid="developer-card">
    <h2 className="text-sm font-semibold">{text.title}</h2>
    <a className="dev-link" href="https://github.com/berikkqw" target="_blank" rel="noreferrer" title={text.open}>
      <span className="dev-avatar" aria-hidden="true">B</span>
      <span><strong>berikkqw</strong><small>github.com/berikkqw</small></span>
    </a>
    <p className="mt-4 text-xs text-muted">{text.charts} <a href="https://www.tradingview.com/" target="_blank" rel="noreferrer" className="underline">tradingview.com</a></p>
  </Card>;
}

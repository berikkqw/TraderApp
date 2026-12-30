import { ShieldCheck, Archive, BookOpenText, Calculator, CalendarDays, ChartCandlestick, ChartNoAxesCombined, ClipboardCheck, Layers3, LayoutDashboard, Newspaper, Settings2, WalletCards } from 'lucide-react';
import type { Page } from '../store/app';

const icons = { tradeEntry: ClipboardCheck, riskDesk: ShieldCheck, dashboard: LayoutDashboard, markets: ChartNoAxesCombined, journal: BookOpenText, strategies: Layers3, calendar: CalendarDays, archive: Archive, chart: ChartCandlestick, dailyPlan: ClipboardCheck, analysis: ChartNoAxesCombined, accounts: WalletCards, lotCalculator: Calculator, news: Newspaper, settings: Settings2 };

export function Icon({ name, className = 'size-5' }: { name: Page; className?: string }) {
  const Glyph = icons[name];
  return <Glyph className={className} strokeWidth={1.7} aria-hidden="true" />;
}

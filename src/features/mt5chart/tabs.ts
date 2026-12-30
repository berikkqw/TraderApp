import type { ChartTimeframe } from '../../../shared/charts';
export type Tab = { id: string; symbol: string; timeframe: ChartTimeframe };
const read = <T,>(key: string, fallback: T): T => { try { const v = localStorage.getItem(key); return v == null ? fallback : JSON.parse(v) as T; } catch { return fallback; } };
const write = (key: string, value: unknown) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Layout only. */ } };
export const newTabId = () => Math.random().toString(36).slice(2, 9);
export const loadTabs = (): { tabs: Tab[]; active: string } => {
  const tabs = read<Tab[]>('charts.tabs', []);
  return { tabs: Array.isArray(tabs) && tabs.length ? tabs : [{ id: newTabId(), symbol: 'XAUUSD', timeframe: 'H1' }], active: read('charts.active', '') };
};
export const saveTabs = (tabs: Tab[], active: string) => { write('charts.tabs', tabs); write('charts.active', active); };
/** Shows a symbol on the chart page, reusing its tab when there is one. */
export function openChartTab(symbol: string, timeframe: ChartTimeframe) {
  const { tabs, active } = loadTabs(), current = tabs.find(t => t.id === active), found = current?.symbol === symbol ? current : tabs.find(t => t.symbol === symbol);
  const tab = found ?? { id: newTabId(), symbol, timeframe };
  saveTabs(found ? tabs : [...tabs, tab].slice(-12), tab.id);
  window.dispatchEvent(new Event('charts:reload'));
}

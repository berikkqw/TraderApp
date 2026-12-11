import type { Page } from '../store/app';

export const workspaceGroups: { name: string; pages: Page[] }[] = [
  { name: 'overview', pages: ['dashboard', 'accounts', 'tradeEntry', 'riskDesk'] },
  { name: 'market', pages: ['analysis', 'chart', 'markets'] },
  { name: 'planning', pages: ['dailyPlan', 'strategies', 'lotCalculator'] },
  { name: 'review', pages: ['journal', 'calendar', 'archive'] },
];

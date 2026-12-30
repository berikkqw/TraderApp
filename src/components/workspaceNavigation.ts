import type { Page } from '../store/app';

/** TraderApp 2.0: MT5 overview, planning and review only. */
export const workspaceGroups: { name: string; pages: Page[] }[] = [
  { name: 'chart', pages: ['chart'] },
  { name: 'overview', pages: ['dashboard', 'accounts'] },
  { name: 'planning', pages: ['dailyPlan', 'strategies', 'lotCalculator'] },
  { name: 'news', pages: ['news'] },
  { name: 'review', pages: ['journal', 'archive'] },
];
export const activePages = new Set<Page>([...workspaceGroups.flatMap(group => group.pages), 'settings']);

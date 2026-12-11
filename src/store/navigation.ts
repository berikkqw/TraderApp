import { create } from 'zustand';
import { useAppStore } from './app';

export type NavigationTarget =
  | { page: 'archive'; tradeId: string; review?: boolean }
  | { page: 'dailyPlan'; accountId: string; date: string }
  | { page: 'journal'; date: string; entryId?: string }
  | { page: 'calendar'; date: string; eventId?: string };

/** In-memory links select a record after its feature mounts; no filesystem/URL routing. */
export const useNavigationStore = create<{
  target: NavigationTarget | null;
  navigate(target: NavigationTarget): void;
  consume(): void;
}>(set => ({
  target: null,
  navigate: target => { set({ target }); useAppStore.getState().setPage(target.page); },
  consume: () => set({ target: null }),
}));

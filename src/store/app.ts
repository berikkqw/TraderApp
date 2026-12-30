import { create } from 'zustand';
import type { Language, Settings } from '../../shared/ipc';
import type { ThemePreference } from '../../shared/settings';
import i18n from '../i18n';

export const pages = ['tradeEntry', 'dashboard', 'riskDesk', 'markets', 'journal', 'strategies', 'calendar', 'archive', 'chart', 'dailyPlan', 'analysis', 'accounts', 'lotCalculator', 'news', 'settings'] as const;
export type Page = typeof pages[number];
/** Pages removed in 2.0; old links and desktop events land on the overview. */
export const retiredPages = new Set<Page>(['tradeEntry', 'riskDesk', 'markets', 'analysis', 'calendar']);
export type DashboardRange = 'today' | '7d' | '30d' | 'all';

const sidebarPreferenceKey = 'traderapp.sidebarPinned';
function initialSidebarCollapsed(): boolean {
  try { return localStorage.getItem(sidebarPreferenceKey) !== 'true'; }
  catch { return true; }
}

type AppState = {
  page: Page;
  dashboardRange: DashboardRange;
  selectedAccountId: string | null;
  selectedExchangeId: string | null;
  sidebarCollapsed: boolean;
  settings: Settings | null;
  loadStatus: 'idle' | 'loading' | 'ready' | 'error';
  saving: boolean;
  saveError: boolean;
  setPage(page: Page): void;
  setDashboardRange(range: DashboardRange): void;
  setSelectedAccountId(accountId: string | null): void;
  setSelectedExchangeId(id: string | null): void;
  toggleSidebar(): void;
  loadSettings(): Promise<void>;
  setLanguage(language: Language): Promise<void>;
  setTheme(theme: ThemePreference): Promise<void>;
};

export const useAppStore = create<AppState>((set, get) => ({
  page: 'chart',
  dashboardRange: '30d',
  selectedAccountId: null,
  selectedExchangeId: null,
  sidebarCollapsed: initialSidebarCollapsed(),
  settings: null,
  loadStatus: 'idle',
  saving: false,
  saveError: false,
  setPage: page => set({ page: retiredPages.has(page) ? 'dashboard' : page }),
  setDashboardRange: dashboardRange => set({ dashboardRange }),
  setSelectedAccountId: selectedAccountId => set({ selectedAccountId, selectedExchangeId: null }),
  setSelectedExchangeId: selectedExchangeId => set({ selectedExchangeId, selectedAccountId: null }),
  toggleSidebar: () => set(state => {
    const sidebarCollapsed = !state.sidebarCollapsed;
    try { localStorage.setItem(sidebarPreferenceKey, String(!sidebarCollapsed)); } catch { /* Navigation remains usable when storage is unavailable. */ }
    return { sidebarCollapsed };
  }),
  loadSettings: async () => {
    // React StrictMode mounts effects twice; only one initialization may run.
    if (get().loadStatus === 'loading' || get().loadStatus === 'ready') return;
    set({ loadStatus: 'loading' });
    try {
      const settings = await window.desktop.invoke('settings:get', undefined);
      await i18n.changeLanguage(settings.language);
      set({ settings, loadStatus: 'ready' });
    } catch {
      set({ loadStatus: 'error' });
    }
  },
  setLanguage: async language => {
    if (!get().settings || get().saving || get().settings?.language === language) return;
    set({ saving: true, saveError: false });
    try {
      const settings = await window.desktop.invoke('settings:set', { key: 'language', value: language });
      await i18n.changeLanguage(settings.language);
      set({ settings, saving: false });
    } catch {
      // Keep the last persisted value selected; the user can select again to retry.
      set({ saving: false, saveError: true });
    }
  },
  setTheme: async theme => {
    if (!get().settings || get().saving || get().settings?.theme === theme) return;
    set({ saving: true, saveError: false });
    try {
      const settings = await window.desktop.invoke('settings:set', { key: 'theme', value: theme });
      set({ settings, saving: false });
    } catch {
      set({ saving: false, saveError: true });
    }
  },
}));


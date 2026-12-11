import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Settings } from '../../shared/ipc';
import i18n from '../i18n';
import { useAppStore } from './app';

vi.mock('../i18n', () => ({ default: { changeLanguage: vi.fn().mockResolvedValue(undefined) } }));

const invoke = vi.fn();
const russian: Settings = { language: 'ru', theme: 'night' };
const kazakh: Settings = { language: 'kk', theme: 'night' };

beforeEach(() => {
  vi.clearAllMocks();
  invoke.mockReset();
  vi.stubGlobal('window', { desktop: { invoke } });
  useAppStore.setState({ page: 'dashboard', dashboardRange: '30d', selectedAccountId: null, sidebarCollapsed: false, settings: null, loadStatus: 'idle', saving: false, saveError: false });
});

afterEach(() => { vi.unstubAllGlobals(); });

describe('settings state', () => {
  it('persists whether navigation is pinned without sending a settings request', () => {
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { setItem });
    useAppStore.setState({ sidebarCollapsed: true });
    useAppStore.getState().toggleSidebar();
    expect(setItem).toHaveBeenLastCalledWith('traderapp.sidebarPinned', 'true');
    useAppStore.getState().toggleSidebar();
    expect(setItem).toHaveBeenLastCalledWith('traderapp.sidebarPinned', 'false');
    expect(invoke).not.toHaveBeenCalled();
  });
  it('keeps navigation usable when the browser cannot persist its preference', () => {
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('Storage is unavailable'); } });
    useAppStore.setState({ sidebarCollapsed: true });
    expect(() => useAppStore.getState().toggleSidebar()).not.toThrow();
    expect(useAppStore.getState().sidebarCollapsed).toBe(false);
  });
  it('shares dashboard scope and sidebar collapse state without modifying settings', () => {
    useAppStore.getState().setSelectedAccountId('account-a');
    useAppStore.getState().setDashboardRange('7d');
    const initial = useAppStore.getState().sidebarCollapsed;
    useAppStore.getState().toggleSidebar();
    expect(useAppStore.getState()).toMatchObject({ selectedAccountId: 'account-a', dashboardRange: '7d', sidebarCollapsed: !initial, settings: null });
    useAppStore.getState().setSelectedAccountId(null);
    expect(useAppStore.getState().selectedAccountId).toBeNull();
  });
  it('changes themes only after persistence and preserves the last theme on failure', async () => {
    useAppStore.setState({ settings: russian, loadStatus: 'ready' });
    let finish!: (settings: Settings) => void;
    invoke.mockReturnValueOnce(new Promise<Settings>(resolve => { finish = resolve; }));
    const saving = useAppStore.getState().setTheme('day');
    expect(invoke).toHaveBeenCalledWith('settings:set', { key: 'theme', value: 'day' });
    expect(useAppStore.getState().settings?.theme).toBe('night');
    finish({ ...russian, theme: 'day' });
    await saving;
    expect(useAppStore.getState()).toMatchObject({ settings: { ...russian, theme: 'day' }, saving: false });
    invoke.mockRejectedValueOnce(new Error('Unable to save'));
    await useAppStore.getState().setTheme('system');
    expect(useAppStore.getState()).toMatchObject({ settings: { ...russian, theme: 'day' }, saving: false, saveError: true });
  });
  it('prevents concurrent theme and language updates', async () => {
    await useAppStore.getState().setTheme('day');
    expect(invoke).not.toHaveBeenCalled();
    useAppStore.setState({ settings: russian, loadStatus: 'ready' });
    let finish!: (settings: Settings) => void;
    invoke.mockReturnValueOnce(new Promise<Settings>(resolve => { finish = resolve; }));
    const saving = useAppStore.getState().setTheme('system');
    await useAppStore.getState().setLanguage('kk');
    await useAppStore.getState().setTheme('day');
    expect(invoke).toHaveBeenCalledTimes(1);
    finish({ ...russian, theme: 'system' });
    await saving;
  });
  it('loads the persisted language once even when initialization runs twice', async () => {
    let finish!: (settings: Settings) => void;
    invoke.mockReturnValue(new Promise<Settings>(resolve => { finish = resolve; }));

    const first = useAppStore.getState().loadSettings();
    const second = useAppStore.getState().loadSettings();
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(useAppStore.getState().loadStatus).toBe('loading');

    finish(kazakh);
    await Promise.all([first, second]);
    expect(i18n.changeLanguage).toHaveBeenCalledWith('kk');
    expect(useAppStore.getState()).toMatchObject({ settings: kazakh, loadStatus: 'ready' });
  });

  it('allows retry after loading fails', async () => {
    invoke.mockRejectedValueOnce(new Error('Database unavailable')).mockResolvedValueOnce(russian);
    await useAppStore.getState().loadSettings();
    expect(useAppStore.getState()).toMatchObject({ settings: null, loadStatus: 'error' });
    await useAppStore.getState().loadSettings();
    expect(useAppStore.getState()).toMatchObject({ settings: russian, loadStatus: 'ready' });
  });

  it('changes the interface language only after persistence succeeds', async () => {
    useAppStore.setState({ settings: russian, loadStatus: 'ready' });
    let finish!: (settings: Settings) => void;
    invoke.mockReturnValue(new Promise<Settings>(resolve => { finish = resolve; }));

    const save = useAppStore.getState().setLanguage('kk');
    expect(invoke).toHaveBeenCalledWith('settings:set', { key: 'language', value: 'kk' });
    expect(useAppStore.getState()).toMatchObject({ settings: russian, saving: true });
    expect(i18n.changeLanguage).not.toHaveBeenCalled();

    finish(kazakh);
    await save;
    expect(i18n.changeLanguage).toHaveBeenCalledWith('kk');
    expect(useAppStore.getState()).toMatchObject({ settings: kazakh, saving: false, saveError: false });
  });

  it('keeps the saved language after a write fails and supports another attempt', async () => {
    useAppStore.setState({ settings: russian, loadStatus: 'ready' });
    invoke.mockRejectedValueOnce(new Error('Write failed')).mockResolvedValueOnce(kazakh);
    await useAppStore.getState().setLanguage('kk');
    expect(useAppStore.getState()).toMatchObject({ settings: russian, saving: false, saveError: true });
    expect(i18n.changeLanguage).not.toHaveBeenCalled();
    await useAppStore.getState().setLanguage('kk');
    expect(useAppStore.getState()).toMatchObject({ settings: kazakh, saving: false, saveError: false });
  });

  it('prevents overlapping writes and writes before settings are loaded', async () => {
    await useAppStore.getState().setLanguage('kk');
    expect(invoke).not.toHaveBeenCalled();
    useAppStore.setState({ settings: russian, loadStatus: 'ready' });
    let finish!: (settings: Settings) => void;
    invoke.mockReturnValue(new Promise<Settings>(resolve => { finish = resolve; }));

    const first = useAppStore.getState().setLanguage('kk');
    await useAppStore.getState().setLanguage('kk');
    expect(invoke).toHaveBeenCalledTimes(1);
    finish(kazakh);
    await first;
  });
});

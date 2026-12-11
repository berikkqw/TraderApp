import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyTheme, initialThemePreference, resolveTheme } from './theme';

afterEach(() => vi.unstubAllGlobals());
describe('theme preferences', () => {
  it.each([
    ['night', false, 'night'], ['night', true, 'night'], ['day', false, 'day'], ['day', true, 'day'],
    ['system', false, 'day'], ['system', true, 'night'],
  ] as const)('resolves %s with system dark=%s to %s', (preference, systemDark, expected) => {
    expect(resolveTheme(preference, systemDark)).toBe(expected);
  });
  it('reads the preference seeded by preload and defaults safely', () => {
    expect(initialThemePreference()).toBe('night');
    const dataset = { themePreference: 'system' };
    vi.stubGlobal('document', { documentElement: { dataset } });
    expect(initialThemePreference()).toBe('system');
    dataset.themePreference = 'day';
    expect(initialThemePreference()).toBe('day');
    dataset.themePreference = 'invalid';
    expect(initialThemePreference()).toBe('night');
  });
  it('updates CSS state and native form color scheme together while preserving System choice', () => {
    const element = { dataset: {} as Record<string, string>, style: { colorScheme: '' } };
    vi.stubGlobal('document', { documentElement: element });
    expect(applyTheme('system', false)).toBe('day');
    expect(element.dataset).toEqual({ themePreference: 'system', theme: 'day' });
    expect(element.style.colorScheme).toBe('light');
    expect(applyTheme('system', true)).toBe('night');
    expect(element.dataset).toEqual({ themePreference: 'system', theme: 'night' });
    expect(element.style.colorScheme).toBe('dark');
  });
});

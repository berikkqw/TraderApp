export type Language = 'ru' | 'kk' | 'en';
export const themes = ['night', 'day', 'system'] as const;
export type ThemePreference = typeof themes[number];
export type ResolvedTheme = 'night' | 'day';
export type Settings = { language: Language; theme: ThemePreference };
export type SettingKey = keyof Settings;

// Mapping over keys preserves the relationship between a key and its value.
export type SettingUpdate = {
  [Key in SettingKey]: { key: Key; value: Settings[Key] };
}[SettingKey];

/** IPC payloads are untrusted at runtime, even when the renderer is typed. */
export function parseSettingUpdate(request: unknown): SettingUpdate {
  if (typeof request !== 'object' || request === null || Array.isArray(request)) {
    throw new Error('Invalid settings payload.');
  }
  if (!('key' in request) || !('value' in request)) {
    throw new Error('Invalid settings payload.');
  }
  if (Object.keys(request).some((key) => key !== 'key' && key !== 'value')) {
    throw new Error('Invalid settings payload.');
  }
  if (request.key === 'language' && (request.value === 'ru' || request.value === 'kk' || request.value === 'en')) {
    return { key: 'language', value: request.value };
  }
  if (request.key === 'theme' && (request.value === 'night' || request.value === 'day' || request.value === 'system' || request.value === 'dark')) {
    return { key: 'theme', value: request.value === 'dark' ? 'night' : request.value };
  }
  throw new Error('Unsupported setting value.');
}

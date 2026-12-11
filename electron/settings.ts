import type Database from 'better-sqlite3';
import { parseSettingUpdate, type Settings } from '../shared/settings.js';

export function getSettings(db: Database.Database): Settings {
  const rows = db.prepare('SELECT key, value FROM settings').all() as {
    key: string;
    value: string;
  }[];
  const values = Object.fromEntries(rows.map((row) => [row.key, row.value]));
  if ((values.language !== 'ru' && values.language !== 'kk' && values.language !== 'en') || !['dark', 'night', 'day', 'system'].includes(values.theme)) {
    throw new Error('Stored settings are missing or invalid.');
  }
  return { language: values.language, theme: values.theme === 'dark' ? 'night' : values.theme as Settings['theme'] };
}

export function setSetting(db: Database.Database, request: unknown): Settings {
  const update = parseSettingUpdate(request);
  return db.transaction(() => {
    const result = db.prepare('UPDATE settings SET value = ? WHERE key = ?').run(update.value, update.key);
    if (result.changes !== 1) {
      throw new Error('Requested setting is missing.');
    }
    return getSettings(db);
  })();
}

import type { IpcMainInvokeEvent } from 'electron';
import type Database from 'better-sqlite3';
import { getSettings, setSetting } from '../settings.js';
import { handleIpc } from './handle.js';
import type { Settings } from '../../shared/settings.js';

export function registerSettingsIpc(db: Database.Database, isTrustedSender: (event: IpcMainInvokeEvent) => boolean, onChange?: (settings: Settings) => void): void {
  handleIpc('settings:get', isTrustedSender, request => {
    if (request !== undefined) throw new Error('Unexpected settings:get payload');
    return getSettings(db);
  });
  handleIpc('settings:set', isTrustedSender, request => {
    const settings = setSetting(db, request);
    onChange?.(settings);
    return settings;
  });
}

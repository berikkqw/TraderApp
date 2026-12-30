/// <reference lib="dom" />
import { contextBridge, ipcRenderer } from 'electron';
import type { DesktopApi, IpcChannel } from '../shared/ipc.js';
import type { ChartStreamEvent } from '../shared/charts.js';

// Main resolves persisted preferences before creating this window. Apply them
// before its first visible paint; never read the settings database in preload.
const themePreference = process.argv.find(value => value.startsWith('--traderapp-theme='))?.split('=')[1];
const startupTheme = process.argv.find(value => value.startsWith('--traderapp-resolved-theme='))?.split('=')[1];
function applyStartupTheme(): boolean {
  if (!document.documentElement) return false;
  const preference = themePreference === 'day' || themePreference === 'system' ? themePreference : 'night';
  document.documentElement.dataset.themePreference = preference;
  document.documentElement.dataset.theme = startupTheme === 'day' ? 'day' : 'night';
  document.documentElement.style.colorScheme = startupTheme === 'day' ? 'light' : 'dark';
  return true;
}
if (!applyStartupTheme()) {
  const observer = new MutationObserver(() => { if (applyStartupTheme()) observer.disconnect(); });
  observer.observe(document, { childList: true });
}

// Sandboxed preload stays CommonJS and only loads Electron at runtime.
const allowedChannels: IpcChannel[] = [
  'workspace:notes', 'workspace:note-save', 'workspace:cards', 'workspace:card-save', 'workspace:card-delete', 'workspace:pick-video',
  'workspace:shots', 'workspace:shot-save', 'workspace:shot-delete', 'workspace:mistakes', 'ai:status', 'ai:ask', 'voice:status', 'voice:setup', 'voice:hear', 'voice:microphone', 'mt5:candles', 'mt5:drawings-load', 'mt5:drawings-save', 'skills:create', 'skills:draft-save', 'skills:draft-discard', 'voice:cloud-status', 'voice:cloud-key', 'market-news:list', 'skills:list', 'skills:get', 'skills:status', 'skills:cancel', 'skills:toggle', 'skills:delete', 'skills:learn', 'skills:export', 'workspace:mistake-save', 'workspace:mistake-delete',
  'mobile:status', 'mobile:start', 'mobile:stop',
  'update:status', 'update:check', 'update:download', 'update:install',
  'paper:status', 'paper:control',
  'license:status', 'license:import', 'license:copy-device',
  'risk:snapshot', 'risk:gate', 'risk:configure', 'risk:observe', 'risk:choices', 'risk:link', 'risk:unlink',
  'clipboard:price', 'telegram:status', 'telegram:configure', 'telegram:disable', 'telegram:forget',
  'desktop:status', 'desktop:notifications', 'desktop:test-notification',
  'assistant:decide', 'signals:record', 'signals:list', 'calendar:notes', 'calendar:note-delete', 'assistant:personalize', 'assistant:transcribe', 'assistant:microphone', 'assistant:microphone-settings',
  'assistant:state', 'assistant:configure', 'assistant:ask', 'assistant:clear', 'assistant:cancel',
  'markets:snapshot', 'markets:history',
  'prop:create', 'prop:get', 'prop:update', 'prop:payout', 'prop:signals',
  'ledger:list', 'ledger:save', 'ledger:delete',
  'broker:cloud-status', 'broker:cloud-configure', 'broker:cloud-clear', 'broker:cloud-login',
  'exchange:list', 'exchange:get', 'exchange:test', 'exchange:connect', 'exchange:sync', 'exchange:enable-futures', 'exchange:disconnect', 'exchange:delete',
  'dashboard:snapshot', 'dashboard:portfolio',
  'analysis:context', 'analysis:configure',
  'chart:context', 'chart:settings-set', 'chart:symbols', 'chart:history', 'chart:subscribe', 'chart:unsubscribe',
  'chart:drawings-list', 'chart:drawings-create', 'chart:drawings-update', 'chart:drawings-delete', 'chart:open-trades',
  'settings:get', 'settings:set',
  'accounts:list', 'accounts:get', 'accounts:create', 'accounts:update', 'accounts:delete',
  'transactions:create', 'transactions:update', 'transactions:delete',
  'broker:test', 'broker:connect', 'broker:sync', 'broker:disconnect', 'broker:interval',
  'broker:import-preview', 'broker:import-confirm',
  'instruments:list', 'instruments:update',
  'strategies:list', 'strategies:get', 'strategies:create', 'strategies:update', 'strategies:delete', 'strategies:clone',
  'planning:get-settings', 'planning:set-settings', 'planning:snapshot', 'planning:save-daily', 'planning:create',
  'planning:cancel', 'planning:start-manual', 'planning:close-manual', 'planning:review', 'planning:link', 'planning:unlink',
  'planning:upload-screenshot', 'planning:screenshot',
  'archive:list', 'archive:get', 'archive:update-execution', 'archive:delete', 'archive:tag', 'archive:export',
  'archive:get-sessions', 'archive:set-sessions',
  'mistakes:list', 'mistakes:create', 'mistakes:update', 'mistakes:delete',
  'journal:list', 'journal:get', 'journal:create', 'journal:update', 'journal:delete', 'journal:upload-image', 'journal:image',
  'calendar:month', 'calendar:day', 'news:list', 'news:get', 'news:create', 'news:update', 'news:delete', 'news:import-preview', 'news:import-confirm',
];
const api: DesktopApi = {
  onDesktopEvent: callback => {
    if (typeof callback !== 'function') throw new Error('Invalid desktop listener');
    const listener = (_event: Electron.IpcRendererEvent, message: unknown) => {
      if (message === 'open-analysis' || message === 'resume') callback(message);
    };
    ipcRenderer.on('desktop:event', listener);
    return () => { ipcRenderer.removeListener('desktop:event', listener); };
  },
  onVoiceHotkey: callback => {
    if (typeof callback !== 'function') throw new Error('Invalid voice listener');
    const listener = () => callback();
    ipcRenderer.on('voice:hotkey', listener);
    return () => { ipcRenderer.removeListener('voice:hotkey', listener); };
  },
  onChartEvent: callback => {
    if (typeof callback !== 'function') throw new Error('Invalid chart listener');
    const listener = (_event: Electron.IpcRendererEvent, message: ChartStreamEvent) => callback(message);
    ipcRenderer.on('chart:event', listener);
    return () => { ipcRenderer.removeListener('chart:event', listener); };
  },
  invoke: (channel, request) => {
    if (!allowedChannels.includes(channel)) {
      return Promise.reject(new Error('Unsupported IPC channel'));
    }
    return ipcRenderer.invoke(channel, request);
  },
};
contextBridge.exposeInMainWorld('desktop', api);

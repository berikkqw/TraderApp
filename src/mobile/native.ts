import { Capacitor } from '@capacitor/core';
import { Clipboard } from '@capacitor/clipboard';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { desktopRequest } from './connection';

export const nativePlatform = () => Capacitor.getPlatform() === 'android' ? 'Android' : 'iOS';
export const isNative = () => Capacitor.isNativePlatform();

export async function copyText(text: string): Promise<void> {
  if (isNative()) await Clipboard.write({ string: text });
  else await navigator.clipboard.writeText(text);
}

export async function exportJournal(data: string): Promise<void> {
  const filename = 'TraderApp-mobile-journal.json';
  if (isNative()) {
    const result = await Filesystem.writeFile({ path: filename, data, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: 'TraderApp журнал', url: result.uri, dialogTitle: 'Журнал көшірмесін сақтау' });
    return;
  }
  const blob = new Blob([data], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob); link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// The private Sites cookie/session is not available to a bundled native app.
// Do not send native control requests without a separately authenticated backend.
export async function signalRequest(url: string, options: RequestInit): Promise<Response> {
  if (isNative()) {
    const control=url==='./api/control';
    const value=await desktopRequest(control?'/v1/control':'/v1/status',control?'POST':'GET',control?JSON.parse(String(options.body)):undefined);
    return Response.json(value);
  }
  return fetch(url, options);
}



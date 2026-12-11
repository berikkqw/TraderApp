import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import type { IpcChannel, IpcContract } from '../../shared/ipc.js';

let licenseAllowed = () => true;
export function setLicenseGuard(check: () => boolean): void { licenseAllowed = check; }

// Handlers validate payloads at runtime while callers retain typed results.
export function handleIpc<C extends IpcChannel>(
  channel: C,
  isTrustedSender: (event: IpcMainInvokeEvent) => boolean,
  handler: (request: IpcContract[C]['request']) => IpcContract[C]['response'] | Promise<IpcContract[C]['response']>,
): void {
  ipcMain.handle(channel, (event, request: IpcContract[C]['request']) => {
    if (!isTrustedSender(event)) throw new Error('Untrusted IPC sender');
    if (!channel.startsWith('license:') && !licenseAllowed()) throw new Error('LICENSE_REQUIRED');
    return handler(request);
  });
}

import type { IpcMainInvokeEvent } from 'electron';
import type { ExchangeService } from '../exchange-service.js';
import { handleIpc } from './handle.js';

export function registerExchangesIpc(service: ExchangeService, isTrustedSender: (event: IpcMainInvokeEvent) => boolean): void {
  handleIpc('exchange:list', isTrustedSender, () => service.result(() => service.list()));
  handleIpc('exchange:get', isTrustedSender, request => service.result(() => service.get(request)));
  handleIpc('exchange:test', isTrustedSender, request => service.result(() => service.test(request)));
  handleIpc('exchange:connect', isTrustedSender, request => service.result(() => service.connect(request)));
  handleIpc('exchange:sync', isTrustedSender, request => service.result(() => service.sync(request)));
  handleIpc('exchange:enable-futures', isTrustedSender, request => service.result(() => service.enableFutures(request)));
  handleIpc('exchange:disconnect', isTrustedSender, request => service.result(() => service.disconnect(request)));
  handleIpc('exchange:delete', isTrustedSender, request => service.result(() => service.delete(request)));
}

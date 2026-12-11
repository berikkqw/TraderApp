import type { IpcMainInvokeEvent } from 'electron';
import type { BrokerService } from '../broker-service.js';
import { handleIpc } from './handle.js';

export function registerBrokerIpc(service: BrokerService, isTrustedSender: (event: IpcMainInvokeEvent) => boolean): void {
  handleIpc('broker:cloud-status', isTrustedSender, () => service.result(() => service.cloudStatus()));
  handleIpc('broker:cloud-configure', isTrustedSender, request => service.result(() => service.cloudConfigure(request)));
  handleIpc('broker:cloud-clear', isTrustedSender, () => service.result(() => service.cloudClear()));
  handleIpc('broker:cloud-login', isTrustedSender, request => service.result(() => service.cloudLogin(request)));
  handleIpc('broker:test', isTrustedSender, request => service.result(() => service.test(request)));
  handleIpc('broker:connect', isTrustedSender, request => service.result(() => service.connect(request)));
  handleIpc('broker:sync', isTrustedSender, request => service.result(() => service.sync(request)));
  handleIpc('broker:disconnect', isTrustedSender, request => service.result(() => service.disconnect(request)));
  handleIpc('broker:interval', isTrustedSender, request => service.result(() => service.interval(request)));
  handleIpc('broker:import-preview', isTrustedSender, request => service.result(() => service.importPreview(request)));
  handleIpc('broker:import-confirm', isTrustedSender, request => service.result(() => service.importConfirm(request)));
}

import type { IpcMainInvokeEvent } from 'electron';
import { assistantErrors, type AssistantError, type AssistantResult } from '../../shared/assistant.js';
import type { AssistantService } from '../assistant.js';
import { handleIpc } from './handle.js';
async function result<T>(fn: () => T | Promise<T>): Promise<AssistantResult<T>> {
  try { return { ok: true, value: await fn() }; }
  catch (e) { const code = e instanceof Error ? e.message : ''; return { ok: false, error: assistantErrors.includes(code as AssistantError) ? code as AssistantError : 'FAILED' }; }
}
export function registerAssistantIpc(service: AssistantService, trusted: (event: IpcMainInvokeEvent) => boolean,
  onSignals?: (input: import('../../shared/signalArchive.js').SignalArchiveInput) => void) {
  handleIpc('signals:record', trusted, request => result(() => service.recordSignals(request, onSignals)));
  handleIpc('signals:list', trusted, request => result(() => service.listSignals(request)));
  handleIpc('calendar:notes', trusted, request => result(() => service.calendarNotes(request)));
  handleIpc('calendar:note-delete', trusted, request => result(() => service.deleteCalendarNote(request)));
  handleIpc('assistant:decide', trusted, request => result(() => service.decide(request)));
  handleIpc('assistant:personalize', trusted, request => result(() => service.personalize(request)));
  handleIpc('assistant:transcribe', trusted, request => result(() => service.transcribe(request)));
  handleIpc('assistant:state', trusted, () => result(() => service.state()));
  handleIpc('assistant:configure', trusted, request => result(() => service.configure(request)));
  handleIpc('assistant:ask', trusted, request => result(() => service.ask(request)));
  handleIpc('assistant:clear', trusted, () => result(() => service.clear()));
  handleIpc('assistant:cancel', trusted, () => result(() => { service.cancel(); return null; }));
}

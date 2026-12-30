import type { IpcMainInvokeEvent } from 'electron';
import type { AiError, AiResult } from '../../shared/aiAgent.js';
import { AiAgent } from '../ai-agent.js';
import { handleIpc } from './handle.js';

const known: AiError[] = ['NO_CLI', 'AUTH', 'TIMEOUT', 'BUSY', 'FAILED', 'VALIDATION_ERROR', 'CHART_UNAVAILABLE', 'NO_STRATEGY'];
async function result<T>(operation: () => T | Promise<T>): Promise<AiResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) { const code = error instanceof Error ? error.message : ''; return { ok: false, error: known.includes(code as AiError) ? code as AiError : 'FAILED' }; }
}

export function registerAiIpc(trusted: (event: IpcMainInvokeEvent) => boolean, agent: AiAgent): void {
  handleIpc('ai:status', trusted, request => result(() => { if (request !== undefined) throw new Error('VALIDATION_ERROR'); return agent.status(); }));
  handleIpc('ai:ask', trusted, request => result(() => agent.ask(request)));
}

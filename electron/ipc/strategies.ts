import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { StrategyError, StrategyResult } from '../../shared/strategies.js';
import { cloneStrategy, createStrategy, deleteStrategy, getStrategy, listStrategies, updateStrategy } from '../strategies.js';
import { handleIpc } from './handle.js';

function result<T>(operation: () => T): StrategyResult<T> {
  try { return { ok: true, value: operation() }; }
  catch (error) {
    const code = error instanceof Error ? error.message : '';
    const expected: readonly string[] = ['VALIDATION_ERROR', 'STRATEGY_NOT_FOUND', 'STRATEGY_CONFLICT', 'TEMPLATE_READ_ONLY', 'STATS_OVERFLOW'];
    return { ok: false, error: expected.includes(code) ? code as StrategyError : 'STRATEGY_SAVE_FAILED' };
  }
}
export function registerStrategiesIpc(db: Database.Database, isTrustedSender: (event: IpcMainInvokeEvent) => boolean): void {
  handleIpc('strategies:list', isTrustedSender, request => listStrategies(db, request));
  handleIpc('strategies:get', isTrustedSender, request => result(() => getStrategy(db, request)));
  handleIpc('strategies:create', isTrustedSender, request => result(() => createStrategy(db, request)));
  handleIpc('strategies:update', isTrustedSender, request => result(() => updateStrategy(db, request)));
  handleIpc('strategies:delete', isTrustedSender, request => result(() => deleteStrategy(db, request)));
  handleIpc('strategies:clone', isTrustedSender, request => result(() => cloneStrategy(db, request)));
}

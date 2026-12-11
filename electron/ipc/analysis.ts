import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { AnalysisConfigError, AnalysisConfigResult } from '../../shared/analysis.js';
import { configureAnalysis, getAnalysisContext } from '../analysis.js';
import { handleIpc } from './handle.js';

function result<T>(operation: () => T): AnalysisConfigResult<T> {
  try { return { ok: true, value: operation() }; }
  catch (error) {
    const code = error instanceof Error ? error.message : '';
    return { ok: false, error: ['VALIDATION_ERROR', 'STRATEGY_NOT_FOUND', 'ANALYSIS_CONFIG_CONFLICT'].includes(code)
      ? code as AnalysisConfigError : 'ANALYSIS_CONFIG_FAILED' };
  }
}
export function registerAnalysisIpc(db: Database.Database, isTrustedSender: (event: IpcMainInvokeEvent) => boolean): void {
  handleIpc('analysis:context', isTrustedSender, request => result(() => getAnalysisContext(db, request)));
  handleIpc('analysis:configure', isTrustedSender, request => result(() => configureAnalysis(db, request)));
}

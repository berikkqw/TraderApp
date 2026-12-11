import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { PlanningError, PlanningResult, ScreenshotAttachment, ValidationCode } from '../../shared/tradePlans.js';
import { cancelTradePlan, closeManualTrade, createTradePlan, getDisciplineSettings, getPlanningSnapshot, linkTrade, reviewTrade, saveDailyPlan, setDisciplineSettings, startManualTrade, unlinkTrade } from '../trade-plans.js';
import type { ScreenshotStore } from '../screenshots.js';
import { handleIpc } from './handle.js';
import { listManualLedger, saveManualLedger, deleteManualLedger } from '../manual-ledger.js';

async function result<T>(operation: () => T | Promise<T>): Promise<PlanningResult<T>> {
  try { return { ok: true, value: await operation() }; }
  catch (error) {
    const code = error instanceof Error ? error.message : '';
    const expected = ['PROP_HISTORY_LOCKED','VALIDATION_ERROR','ACCOUNT_NOT_FOUND','TRADE_NOT_FOUND','STRATEGY_NOT_FOUND','INSTRUMENT_NOT_FOUND','NEWS_NOT_FOUND','TRADE_CONFLICT','PLAN_BLOCKED','INVALID_STATE','BROKER_READ_ONLY','LINK_NOT_ALLOWED','SCREENSHOT_INVALID'];
    const issues = error instanceof Error && 'issues' in error ? error.issues as ValidationCode[] : undefined;
    return { ok: false, error: expected.includes(code) ? code as PlanningError : 'PLANNING_FAILED', ...(issues ? { issues } : {}) };
  }
}
export function registerPlanningIpc(db: Database.Database, trusted: (event: IpcMainInvokeEvent) => boolean, screenshots: ScreenshotStore, upload: () => Promise<ScreenshotAttachment | null>): void {
  const deps = { validateScreenshot: screenshots.valid };
  handleIpc('ledger:list', trusted, request => result(() => listManualLedger(db, request)));
  handleIpc('ledger:save', trusted, request => result(() => saveManualLedger(db, request)));
  handleIpc('ledger:delete', trusted, request => result(() => deleteManualLedger(db, request)));
  handleIpc('planning:get-settings', trusted, request => result(() => { if (request !== undefined) throw new Error('VALIDATION_ERROR'); return getDisciplineSettings(db); }));
  handleIpc('planning:set-settings', trusted, request => result(() => setDisciplineSettings(db, request)));
  handleIpc('planning:snapshot', trusted, request => result(() => getPlanningSnapshot(db, request)));
  handleIpc('planning:save-daily', trusted, request => result(() => saveDailyPlan(db, request)));
  handleIpc('planning:create', trusted, request => result(() => createTradePlan(db, request, deps)));
  handleIpc('planning:cancel', trusted, request => result(() => cancelTradePlan(db, request)));
  handleIpc('planning:start-manual', trusted, request => result(() => startManualTrade(db, request, deps)));
  handleIpc('planning:close-manual', trusted, request => result(() => closeManualTrade(db, request, deps)));
  handleIpc('planning:review', trusted, request => result(() => reviewTrade(db, request, deps)));
  handleIpc('planning:link', trusted, request => result(() => linkTrade(db, request)));
  handleIpc('planning:unlink', trusted, request => result(() => unlinkTrade(db, request)));
  handleIpc('planning:upload-screenshot', trusted, request => result(() => { if (request !== undefined) throw new Error('VALIDATION_ERROR'); return upload(); }));
  handleIpc('planning:screenshot', trusted, request => result(() => screenshots.read(request)));
}

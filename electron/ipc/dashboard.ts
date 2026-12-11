import { getPortfolioOverview } from '../portfolio-overview.js';
import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { DashboardResult, DashboardSnapshot } from '../../shared/dashboard.js';
import { getDashboardSnapshot } from '../dashboard.js';
import { handleIpc } from './handle.js';

export function registerDashboardIpc(db: Database.Database, isTrustedSender: (event: IpcMainInvokeEvent) => boolean): void {
  handleIpc('dashboard:portfolio', isTrustedSender, request => {
    try { return { ok: true, value: getPortfolioOverview(db, request) }; }
    catch(error) { const code=error instanceof Error?error.message:'';return {ok:false,error:code==='VALIDATION_ERROR'||code==='STATS_OVERFLOW'?code:'DASHBOARD_FAILED'}; }
  });
  handleIpc('dashboard:snapshot', isTrustedSender, (request): DashboardResult<DashboardSnapshot> => {
    try { return { ok: true, value: getDashboardSnapshot(db, request) }; }
    catch (error) {
      const code = error instanceof Error ? error.message : '';
      return { ok: false, error: code === 'VALIDATION_ERROR' || code === 'ACCOUNT_NOT_FOUND' || code === 'STATS_OVERFLOW' ? code : 'DASHBOARD_FAILED' };
    }
  });
}

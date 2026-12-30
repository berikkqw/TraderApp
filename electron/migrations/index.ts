import { migration as trendPullback } from './026_trend_pullback.js';
import { migration as workspaceV2 } from './027_workspace_v2.js';
import { migration as mistakeNotes } from './028_mistake_notes.js';
import { migration as ictSmcH1 } from './025_ict_smc_h1.js';
import { migration as riskDesk } from './024_risk_desk.js';
import { migration as telegram } from './023_telegram.js';
import { migration as exchangeIncome } from './022_exchange_income.js';
import { migration as ict2 } from './021_ict2.js';
import { migration as propAccounts } from './020_prop_accounts.js';
import { migration as assistantActionsSignals } from './019_assistant_actions_signals.js';
import { migration as assistant } from './017_assistant.js';
import { migration as assistantPersonalization } from './018_assistant_personalization.js';
import { migration as cryptoPlaybooks } from './015_crypto_playbooks.js';
import { migration as astanaSessions } from './016_astana_sessions.js';
import type Database from 'better-sqlite3';
import { migration as settings } from './001_settings.js';
import { migration as schema } from './002_schema.js';
import { migration as referenceData } from './003_seed_reference_data.js';
import { migration as brokerConnection } from './004_broker_connection.js';
import { migration as strategies } from './005_strategies.js';
import { migration as tradePlans } from './006_trade_plans.js';
import { migration as archive } from './007_archive.js';
import { migration as journalCalendar } from './008_journal_calendar.js';
import { migration as charts } from './009_charts.js';
import { migration as analysis } from './010_analysis.js';
import { migration as exchanges } from './011_exchanges.js';
import { migration as cloudGateway } from './012_cloud_gateway.js';
import { migration as manualLedger } from './013_manual_ledger.js';
import { migration as markets } from './014_markets.js';

export interface Migration {
  readonly version: number;
  /** Table rebuilds must disable FK actions before BEGIN, then verify before COMMIT. */
  readonly foreignKeysOff?: boolean;
  up(db: Database.Database): void;
}

// Add each numbered migration file here in ascending order. Never edit an
// already shipped migration; append another file to evolve existing databases.
export const migrations: readonly Migration[] = [settings, schema, referenceData, brokerConnection, strategies, tradePlans, archive, journalCalendar, charts, analysis, exchanges, cloudGateway, manualLedger, markets, cryptoPlaybooks, astanaSessions, assistant, assistantPersonalization, assistantActionsSignals, propAccounts, ict2, exchangeIncome, telegram, riskDesk, ictSmcH1, trendPullback, workspaceV2, mistakeNotes];

import type Database from 'better-sqlite3';
import { analysisAnalyzerIds, type AnalysisContext, type AnalysisAnalyzerId, type StrategyAnalysisConfig } from '../shared/analysis.js';
import { listStrategies } from './strategies.js';
import { getSessionSettings } from './session-settings.js';

export function getAnalysisContext(db: Database.Database, request: unknown = undefined): AnalysisContext {
  if (request !== undefined) throw new Error('VALIDATION_ERROR');
  return db.transaction(() => {
    const saved = new Map((db.prepare('SELECT strategy_id AS strategyId, analyzer_id AS analyzerId, revision FROM strategy_analysis').all() as StrategyAnalysisConfig[])
      .map(config => [config.strategyId, config]));
    return { sessions: getSessionSettings(db), strategies: listStrategies(db).map(strategy => ({
      strategy, config: saved.get(strategy.id) ?? { strategyId: strategy.id, analyzerId: strategy.templateKey === 'ict-smc-h1' ? 'ict' : strategy.templateKey, revision: 0 },
    })) };
  })();
}

export function configureAnalysis(db: Database.Database, input: unknown): StrategyAnalysisConfig {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('VALIDATION_ERROR');
  const row = input as Record<string, unknown>;
  if (Object.keys(row).length !== 3 || !Object.keys(row).every(key => ['strategyId', 'analyzerId', 'expectedRevision'].includes(key))
    || typeof row.strategyId !== 'string' || !row.strategyId.trim() || row.strategyId !== row.strategyId.trim()
    // eslint-disable-next-line no-control-regex -- Reject control characters in untrusted identifiers.
    || row.strategyId.length > 100 || /[\u0000-\u001f\u007f]/.test(row.strategyId)
    || !(row.analyzerId === null || analysisAnalyzerIds.includes(row.analyzerId as AnalysisAnalyzerId))
    || typeof row.expectedRevision !== 'number' || !Number.isSafeInteger(row.expectedRevision)
    || row.expectedRevision < 0 || row.expectedRevision >= Number.MAX_SAFE_INTEGER) throw new Error('VALIDATION_ERROR');
  const strategyId = row.strategyId, analyzerId = row.analyzerId as AnalysisAnalyzerId | null, revision = row.expectedRevision + 1;
  return db.transaction(() => {
    if (!db.prepare('SELECT id FROM strategies WHERE id = ?').get(strategyId)) throw new Error('STRATEGY_NOT_FOUND');
    const current = db.prepare('SELECT revision FROM strategy_analysis WHERE strategy_id = ?').get(strategyId) as { revision: number } | undefined;
    if ((current?.revision ?? 0) !== row.expectedRevision) throw new Error('ANALYSIS_CONFIG_CONFLICT');
    db.prepare(`INSERT INTO strategy_analysis(strategy_id, analyzer_id, revision, updated_at) VALUES (?, ?, ?, ?)
      ON CONFLICT(strategy_id) DO UPDATE SET analyzer_id=excluded.analyzer_id, revision=excluded.revision, updated_at=excluded.updated_at`)
      .run(strategyId, analyzerId, revision, new Date().toISOString());
    return { strategyId, analyzerId, revision };
  })();
}

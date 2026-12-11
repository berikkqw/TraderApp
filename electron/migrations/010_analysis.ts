import type { Migration } from './index.js';

/** Analyzer associations are separate from authored checklists and trade evidence. */
export const migration: Migration = {
  version: 10,
  up(db) {
    db.exec(`CREATE TABLE strategy_analysis (
      strategy_id TEXT PRIMARY KEY REFERENCES strategies(id) ON DELETE CASCADE,
      analyzer_id TEXT CHECK(analyzer_id IS NULL OR analyzer_id IN ('snr','smc','ict')),
      revision INTEGER NOT NULL DEFAULT 1 CHECK(typeof(revision) = 'integer' AND revision > 0),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO strategy_analysis(strategy_id, analyzer_id)
      SELECT id, template_key FROM strategies WHERE is_template = 1 AND template_key IN ('snr','smc','ict');`);
  },
};

import type Database from 'better-sqlite3';
import type { Migration } from './index.js';
import { strategyTemplates } from './005_strategy_templates.js';

/** Additive strategy metadata and explicit inputs for future performance reports. */
export const migration = {
  version: 5,
  up(db: Database.Database) {
    db.exec(`
      ALTER TABLE strategies ADD COLUMN markets_json TEXT NOT NULL DEFAULT '[]'
        CHECK(json_valid(markets_json) AND json_type(markets_json) = 'array');
      ALTER TABLE strategies ADD COLUMN timeframes_json TEXT NOT NULL DEFAULT '[]'
        CHECK(json_valid(timeframes_json) AND json_type(timeframes_json) = 'array');
      ALTER TABLE strategies ADD COLUMN is_template INTEGER NOT NULL DEFAULT 0 CHECK(is_template IN (0,1));
      ALTER TABLE strategies ADD COLUMN template_key TEXT CHECK(template_key IS NULL OR length(trim(template_key)) > 0);
      ALTER TABLE strategies ADD COLUMN translations_json TEXT NOT NULL DEFAULT '{}'
        CHECK(json_valid(translations_json) AND json_type(translations_json) = 'object');
      CREATE UNIQUE INDEX strategies_template_key ON strategies(template_key) WHERE template_key IS NOT NULL;
      CREATE INDEX strategies_template_name ON strategies(is_template, name);
      ALTER TABLE strategy_rules ADD COLUMN group_key TEXT NOT NULL DEFAULT 'entryTrigger'
        CHECK(group_key IN ('htfBias','structure','liquidity','entryTrigger','risk','session'));
      ALTER TABLE strategy_rules ADD COLUMN translations_json TEXT NOT NULL DEFAULT '{}'
        CHECK(json_valid(translations_json) AND json_type(translations_json) = 'object');
      ALTER TABLE trades ADD COLUMN initial_risk_minor INTEGER
        CHECK(initial_risk_minor IS NULL OR (typeof(initial_risk_minor) = 'integer' AND initial_risk_minor BETWEEN 1 AND 1000000000000));
      ALTER TABLE trades ADD COLUMN session TEXT CHECK(session IS NULL OR session IN ('asia','london','newYork','overlap','other'));
      CREATE INDEX trades_strategy_status_close ON trades(strategy_id, status, closed_at);
    `);

    const at = '2026-10-13T00:00:00.000Z';
    const strategy = db.prepare(`INSERT INTO strategies
      (id, name, description, created_at, updated_at, markets_json, timeframes_json, is_template, template_key, translations_json)
      VALUES (@id, @name, @description, @at, @at, @markets, @timeframes, 1, @key, @translations)`);
    const rule = db.prepare(`INSERT INTO strategy_rules
      (id, strategy_id, text, sort_order, is_required, created_at, updated_at, group_key, translations_json)
      VALUES (@id, @strategyId, @text, @order, 1, @at, @at, @group, @translations)`);
    for (const template of strategyTemplates) {
      const id = `strategy:template:${template.key}`;
      strategy.run({ id, key: template.key, name: template.ru.name, description: template.ru.description,
        markets: JSON.stringify(template.markets), timeframes: JSON.stringify(template.timeframes),
        translations: JSON.stringify({ ru: template.ru, kk: template.kk }), at });
      template.rules.forEach((item, order) => rule.run({ id: `${id}:rule:${order + 1}`, strategyId: id,
        text: item.ru, order, group: item.group, translations: JSON.stringify({ ru: item.ru, kk: item.kk }), at }));
    }
  },
} satisfies Migration;

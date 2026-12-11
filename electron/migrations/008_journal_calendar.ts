import type Database from 'better-sqlite3';
import type { Migration } from './index.js';

/** Preserve legacy journal associations/content while adding structured daily reflection. */
export const migration = {
  version: 8,
  up(db: Database.Database) {
    db.exec(`
      ALTER TABLE journal_entries ADD COLUMN mood_rating INTEGER CHECK(mood_rating IS NULL OR (typeof(mood_rating)='integer' AND mood_rating BETWEEN 1 AND 5));
      ALTER TABLE journal_entries ADD COLUMN market_notes TEXT NOT NULL DEFAULT '';
      ALTER TABLE journal_entries ADD COLUMN went_well TEXT NOT NULL DEFAULT '';
      ALTER TABLE journal_entries ADD COLUMN went_wrong TEXT NOT NULL DEFAULT '';
      ALTER TABLE journal_entries ADD COLUMN lessons TEXT NOT NULL DEFAULT '';
      ALTER TABLE journal_entries ADD COLUMN tags_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(tags_json) AND json_type(tags_json)='array');
      ALTER TABLE journal_entries ADD COLUMN attachment_ids_json TEXT NOT NULL DEFAULT '[]' CHECK(json_valid(attachment_ids_json) AND json_type(attachment_ids_json)='array');
      UPDATE journal_entries SET market_notes=content,mood_rating=CASE WHEN trim(mood) IN ('1','2','3','4','5') THEN CAST(trim(mood) AS INTEGER) ELSE NULL END;
      CREATE INDEX journal_entries_date ON journal_entries(entry_date,id);
      CREATE TABLE news_events (
        id TEXT PRIMARY KEY NOT NULL,
        scheduled_at TEXT NOT NULL,
        currency TEXT NOT NULL CHECK(length(currency) BETWEEN 3 AND 6),
        impact TEXT NOT NULL CHECK(impact IN ('low','medium','high')),
        title TEXT NOT NULL CHECK(length(trim(title)) BETWEEN 1 AND 500),
        dedupe_key TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX news_events_scheduled_at ON news_events(scheduled_at,id);
    `);
    // Earlier steps accepted future event IDs before the event catalog existed.
    // Keep their authored labels, but clear links that cannot resolve in this new catalog.
    const plans = db.prepare('SELECT id,structured_json FROM daily_plans').all() as { id: string; structured_json: string }[];
    const updatePlan = db.prepare('UPDATE daily_plans SET structured_json=? WHERE id=?');
    for (const plan of plans) {
      const content = JSON.parse(plan.structured_json) as { news?: unknown[] };
      if (!Array.isArray(content.news)) continue;
      let changed = false;
      content.news = content.news.map(value => {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
        const event = value as { eventId?: unknown };
        if (event.eventId === null || event.eventId === undefined) return value;
        changed = true;
        return { ...event, eventId: null };
      });
      if (changed) updatePlan.run(JSON.stringify(content), plan.id);
    }
  },
} satisfies Migration;

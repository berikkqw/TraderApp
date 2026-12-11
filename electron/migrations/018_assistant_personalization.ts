import type { Migration } from './index.js';
import { defaultPersonalization } from '../../shared/assistantPersonalization.js';
export const migration: Migration = {
  version: 18,
  up(db) {
    db.exec('CREATE TABLE assistant_personalization (id INTEGER PRIMARY KEY CHECK(id=1), preferences TEXT NOT NULL)');
    db.prepare('INSERT INTO assistant_personalization(id,preferences) VALUES(1,?)').run(JSON.stringify(defaultPersonalization));
  },
};

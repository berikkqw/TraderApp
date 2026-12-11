// Opt-in integration check: real local models, synthetic audio, in-memory DB only.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { openDatabase } from '../dist-electron/electron/db.js';
import { AssistantService } from '../dist-electron/electron/assistant.js';
import { LocalAI } from '../dist-electron/electron/local-ai.js';
import { defaultPersonalization } from '../dist-electron/shared/assistantPersonalization.js';

if (!process.env.APPDATA) throw new Error('Run on Windows with local models installed.');
const engine = new LocalAI(path.join(process.env.APPDATA, 'TraderApp', 'local-ai'));
const db = openDatabase(':memory:');
const service = new AssistantService(db, { available: () => false, encrypt: () => { throw new Error('No credentials in this test'); }, decrypt: () => '' },
  { snapshot: async () => ({ fetchedAt: new Date().toISOString(), quotes: [] }) }, fetch, Date.now, engine);
try {
  service.configure({ provider: 'ollama', model: 'qwen3:4b', dailyBriefing: false, dailyHour: 9 });
  service.personalize({ ...defaultPersonalization, name: 'Kaito', microphoneEnabled: true, recognitionLanguage: 'en' });
  const speech = await service.transcribe({ audio: new Uint8Array(await readFile('.artifacts/local-voice.webm')), mimeType: 'audio/webm' });
  assert.match(speech.text, /calendar/i);
  console.log('Real Whisper recognized synthetic speech:', speech.text);
  for (const text of ['1R деген не? Қазақша қысқаша түсіндір.', 'Маған ертеңге план құрастырып бер.']) {
    const started = Date.now();
    const result = await service.ask({ text, language: 'kk', kind: 'chat', watches: [] });
    const answer = result.messages.at(-1).content;
    assert.ok(answer.length > 10 && !/<think>|<tool_call>/.test(answer));
    assert.equal(result.pending, null, 'Underspecified plans must not create a write draft');
    assert.equal(result.actionReceipt, null, 'Writing a plan must not open a page instead');
    console.log(`Real Ollama (${Math.round((Date.now()-started)/1000)}s):`, answer);
  }
} finally { service.dispose(); db.close(); }

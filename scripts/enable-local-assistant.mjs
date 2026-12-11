// Opt-in configuration in Electron MAIN only; never changes microphone consent or trading data.
import { app } from 'electron';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { openDatabase } from '../dist-electron/electron/db.js';
import { LocalAI } from '../dist-electron/electron/local-ai.js';
import { AssistantService } from '../dist-electron/electron/assistant.js';

app.setName('TraderApp');
const root=process.env.TRADERAPP_USER_DATA??path.join(app.getPath('appData'),'TraderApp');
app.setPath('userData',root);
void app.whenReady().then(async()=>{
const engine=new LocalAI(path.join(root,'local-ai'));
let db;
try {
  const model=process.argv.includes('--gguf')?'qwen3:4b-local':'qwen3:4b';
  const ready=await engine.status();
  if(!ready.models.includes(model)||!ready.readyModels.includes('small'))throw Error('Local models are not ready');
  const filename=path.join(root,'traderapp.sqlite');
  if(!existsSync(filename))throw Error('Existing TraderApp profile not found');
  db=openDatabase(filename);
  await db.backup(path.join(root,`before-local-ai-${Date.now()}.sqlite`));
  const service=new AssistantService(db,{available:()=>false,encrypt:()=>{throw Error('Not used');},decrypt:()=>{throw Error('Not used');}},
    {snapshot:async()=>{throw Error('Not used');}});
  const old=service.state().settings;
  db.transaction(()=>{
    service.configure({provider:'ollama',model,dailyBriefing:old.dailyBriefing,dailyHour:old.dailyHour});
    service.personalize({...old.personalization,speechProvider:'local',whisperModel:'small'});
  })();
  console.log(`Free local assistant configured: ${model}. Name, microphone consent and trading data preserved.`);
} catch(error) {
  console.error(error instanceof Error?error.message:'Configuration failed');process.exitCode=1;
} finally {engine.dispose();db?.close();app.exit(process.exitCode??0);}
});

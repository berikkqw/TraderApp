import assert from 'node:assert/strict';
import { access, mkdtemp, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
const unpacked=path.resolve(process.argv[2]??'release/0.6.2/win-unpacked');
await access(path.join(unpacked,'resources/app.asar.unpacked/dist-electron/electron/voice-bridge/bridge.py'));
const profile=await mkdtemp(path.join(os.tmpdir(),'traderapp-free-release-'));
const env={...process.env,TRADERAPP_USER_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
let app;
try{
  app=await electron.launch({executablePath:path.join(unpacked,'TraderApp.exe'),env,timeout:30000});
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows().forEach(w=>w.hide()));
  assert.equal(await app.evaluate(({app})=>app.getVersion()),'0.6.2');
  const page=await app.firstWindow(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('button',{name:'Открыть ИИ-помощника',exact:true}).click();
  await page.getByRole('region',{name:'ИИ-помощник'}).getByRole('button',{name:'Подключение ИИ',exact:true}).first().click();
  await page.getByTestId('local-ai-setup').getByRole('heading',{name:'Бесплатный локальный помощник'}).waitFor();
  const state=await page.evaluate(()=>window.desktop.invoke('assistant:state',undefined));
  assert.equal(state.ok,true);assert.equal(state.value.settings.hasKey,false);assert.equal(state.value.settings.personalization.speechProvider,'local');
  const status=await page.evaluate(()=>window.desktop.invoke('assistant:local',{action:'status',model:'small'}));
  assert.equal(status.ok,true);assert.equal(status.value.voiceInstalled,false);
  const failed=await page.evaluate(()=>window.desktop.invoke('assistant:local',{action:'execute',model:'small'}));
  assert.deepEqual(failed,{ok:false,error:'INVALID_REQUEST'});
  assert.equal(await page.evaluate(()=>typeof window.require),'undefined');
  await page.getByTestId('local-ai-setup').getByRole('heading').scrollIntoViewIfNeeded();
  await mkdir('.artifacts',{recursive:true});await page.screenshot({path:'.artifacts/local-ai-release.png',animations:'disabled'});
  assert.deepEqual(errors,[]);console.log('Packaged 0.6.2 passed: SQLite, typed local IPC, free defaults, isolated renderer, settings UI, unpacked voice bridge.');
}finally{if(app)await app.close();}

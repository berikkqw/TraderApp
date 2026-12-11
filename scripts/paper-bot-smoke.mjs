import assert from 'node:assert/strict';
import {mkdir,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {_electron as electron} from 'playwright';
const root=fileURLToPath(new URL('..',import.meta.url));
await mkdir(path.join(root,'.artifacts/paper-bot'),{recursive:true});
const profile=await mkdtemp(path.join(root,'.artifacts/paper-bot/profile-'));
const env={...process.env,TRADERAPP_USER_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;
let app;
try{
 app=await electron.launch({args:['.'],cwd:root,env,timeout:30000});
 const page=await app.firstWindow();
 await page.getByRole('button',{name:'Настройки',exact:true}).click();
 await page.getByRole('heading',{name:/Демо-бот/}).waitFor();
 const state=await page.evaluate(()=>window.desktop.invoke('paper:status',undefined));
 assert.equal(state.balance,20);assert.equal(state.enabled,false);assert.equal(state.position,null);
 await page.screenshot({path:path.join(root,'.artifacts/paper-bot/panel.png'),fullPage:true});
 // Never enable network scanning or place any exchange order in this UI smoke.
 console.log('Paper panel and IPC verified with isolated 20 USDT profile');
}finally{if(app)await app.close();}

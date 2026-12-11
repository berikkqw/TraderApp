import assert from 'node:assert/strict';
import {mkdir,mkdtemp} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {_electron as electron} from 'playwright';
const root=fileURLToPath(new URL('..',import.meta.url));const dir=path.join(root,'.artifacts/rollback-2026-11-16');await mkdir(dir,{recursive:true});
const profile=await mkdtemp(path.join(dir,'profile-'));const env={...process.env,TRADERAPP_USER_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;
let app;try{
 app=await electron.launch({args:['.'],cwd:root,env,timeout:30000});const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.locator('.workspace-dock').waitFor();
 assert.equal(await page.locator('.terminal-rail').count(),0);
 assert.equal(await page.getByRole('button',{name:'AI / Day Trader',exact:true}).count(),0);
 const dock=await page.locator('.workspace-dock').boundingBox();const viewport=await page.evaluate(()=>({height:innerHeight}));assert.ok(dock.y>viewport.height-100);
 await page.screenshot({path:path.join(dir,'restored-overview.png'),fullPage:true});
 await page.locator('[data-destination="settings"]').click();await page.getByRole('heading',{name:/Демо-бот/}).waitFor();
 assert.equal(await page.locator('option[value="anthropic"]').count(),0);
 const paper=await page.evaluate(()=>window.desktop.invoke('paper:status',undefined));assert.equal(paper.balance,20);assert.equal(paper.enabled,false);
 await page.screenshot({path:path.join(dir,'restored-settings.png'),fullPage:true});assert.deepEqual(errors,[]);
 console.log('Restored bottom navigation, no Claude page/provider, retained paper bot verified');
}finally{if(app)await app.close();}

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
const root=fileURLToPath(new URL('..',import.meta.url)), userData=await mkdtemp(path.join(os.tmpdir(),'traderapp-markets-smoke-'));
const bootstrap=path.join(userData,'bootstrap.mjs'), artifacts=path.join(root,'.artifacts');
const env={...process.env,TRADERAPP_USER_DATA:userData};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
let app;const errors=[];
try {
  await mkdir(artifacts,{recursive:true});
  await writeFile(bootstrap,`import {installMarketsTransport} from ${JSON.stringify(pathToFileURL(path.join(root,'scripts/fixtures/markets-transport.mjs')).href)}; installMarketsTransport(); await import(${JSON.stringify(pathToFileURL(path.join(root,'dist-electron/electron/main.js')).href)});`);
  app=await electron.launch({args:[bootstrap],cwd:root,env,timeout:30000});const page=await app.firstWindow();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
  await page.getByRole('navigation').getByRole('button',{name:'Рынки',exact:true}).click();
  await page.getByTestId('market-btc').waitFor();assert.equal(await page.locator('.market-asset-card').count(),18);
  await page.locator('.market-large-chart .recharts-surface').waitFor();
  await page.getByRole('button',{name:'В избранное: Bitcoin',exact:true}).click();
  await page.getByRole('button',{name:'Избранное',exact:true}).click();assert.equal(await page.locator('.market-asset-card').count(),1);
  await page.getByTestId('markets-page').getByRole('button',{name:'Все',exact:true}).click();
  await page.getByRole('textbox',{name:'Найти актив'}).fill('brent');assert.equal(await page.locator('.market-asset-card').count(),1);
  await page.getByRole('textbox',{name:'Найти актив'}).fill('');
  await page.getByRole('button',{name:'Энергия',exact:true}).click();assert.equal(await page.locator('.market-asset-card').count(),3);
  await page.getByRole('button',{name:'Открыть график: Нефть WTI',exact:true}).click();await page.getByText('С задержкой · дневные данные',{exact:true}).waitFor();
  assert.equal(await page.getByRole('button',{name:'24H',exact:true}).isDisabled(),true);
  await page.getByRole('button',{name:'Металлы',exact:true}).click();await page.getByRole('button',{name:'Открыть график: Золото',exact:true}).click();
  await page.locator('.market-chart-empty').filter({hasText:'Накопление'}).waitFor();
  await page.locator('.market-chart-panel summary').click();assert.equal(await page.locator('.market-chart-panel details').getAttribute('open'),'');
  await page.getByTestId('markets-page').getByRole('button',{name:'Все',exact:true}).click();await page.getByRole('button',{name:'Открыть график: Bitcoin',exact:true}).click();await page.locator('.market-large-chart .recharts-surface').waitFor();
  await page.locator('#main-content').evaluate(el=>el.scrollTop=0);
  for(const theme of ['night','day']){await page.getByTestId('topbar-theme').selectOption(theme);await page.waitForFunction(theme=>document.documentElement.dataset.theme===theme,theme);await page.screenshot({path:path.join(artifacts,`markets-${theme}-qa.png`)});}
  await page.getByTestId('topbar-language').selectOption('kk');await page.getByRole('heading',{name:'Нарықтар',exact:true}).waitFor();
  await page.setViewportSize({width:900,height:700});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await page.screenshot({path:path.join(artifacts,'markets-kk-900-qa.png')});
  await app.close();app=undefined;
  app=await electron.launch({args:[bootstrap],cwd:root,env,timeout:30000});const restart=await app.firstWindow();await restart.getByRole('navigation').getByRole('button',{name:'Нарықтар',exact:true}).click();await restart.getByTestId('market-btc').waitFor();
  assert.equal(await restart.getByRole('button',{name:'Таңдаулыға қосу: Bitcoin',exact:true}).getAttribute('aria-pressed'),'true');
  assert.deepEqual(errors,[]);console.log('Markets desktop smoke passed: 18 assets, groups, favorites persistence, search, daily/observed disclosure, charts, RU/KK, day/night, 900px layout. Synthetic QA prices only.');
} catch(error) { console.error(error); if(app) {const page=await app.firstWindow();await page.screenshot({path:path.join(artifacts,'markets-failure.png')}).catch(()=>{});} throw error; } finally {if(app)await app.close();assert.equal(path.dirname(userData),os.tmpdir());assert.ok(path.basename(userData).startsWith('traderapp-markets-smoke-'));await rm(userData,{recursive:true,force:true,maxRetries:10,retryDelay:500}).catch(error=>console.error('QA cleanup:',error.message));}

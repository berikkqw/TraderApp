import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
const root=process.cwd(),profile=await mkdtemp(path.join(os.tmpdir(),'traderapp-risk-desk-'));
const env={...process.env,TRADERAPP_USER_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
const url=p=>JSON.stringify(pathToFileURL(path.join(root,p)).href);
const bootstrap=path.join(profile,'bootstrap.mjs');let app;
try{
 await writeFile(bootstrap,`
 import {openDatabase} from ${url('dist-electron/electron/db.js')};
 import {createAccount} from ${url('dist-electron/electron/accounts.js')};
 import {saveSignalEvents} from ${url('dist-electron/electron/signal-archive.js')};
 import {RiskDesk} from ${url('dist-electron/electron/risk-desk.js')};
 const db=openDatabase(${JSON.stringify(path.join(profile,'traderapp.sqlite'))}),now=Date.now(),at=new Date(now).toISOString();
 createAccount(db,{name:'Manual USD',broker:'XM',currency:'USD',type:'real',startingBalanceMinor:2000});
 const snapshot={balances:[],positions:[{symbol:'BTCUSDT',category:'linear',positionIndex:0,side:'buy',quantity:'0.01',entryPrice:'60000',markPrice:'60100',unrealizedPnl:'1',pnlAsset:'USDT',stopLoss:null,takeProfit:null,stopCoverage:'unknown'}],futures:{balances:[{asset:'USDT',walletBalance:'20',available:'19',equity:'21',usdValue:null,borrowed:null,locked:null}],income:[],truncated:false},totalEquityUsd:null,totalWalletBalanceUsd:null,warnings:[],historyFrom:new Date(now-86400000).toISOString(),historyTo:at};
 db.prepare("INSERT INTO exchange_connections VALUES(?,?,?,'global',?,NULL,?,?,30,?,'connected',NULL,?,?,?)").run('a','Binance A','binance','a','["BTCUSDT"]','["spot","linear"]',JSON.stringify(snapshot),at,at,at);
 for(const [type,amount] of [['REALIZED_PNL','-0.4'],['COMMISSION','-0.03'],['FUNDING_FEE','-0.02'],['TRANSFER','100']]){const i={type,amount,externalId:type,asset:'USDT',symbol:'BTCUSDT',occurredAt:new Date(now-45000).toISOString()};db.prepare('INSERT INTO exchange_income VALUES(?,?,?,?,?)').run('a',type,type,i.occurredAt,JSON.stringify(i));}
 for(const [id,side,quantity,offset] of [['1','buy','0.1',90000],['2','buy','0.2',60000],['3','sell','0.3',30000]]){const f={externalId:id,orderId:id,category:'linear',symbol:'BTCUSDT',side,quantity,price:side==='buy'?'110':'108.66666667',value:null,fee:'0.01',feeAsset:'USDT',positionSide:'BOTH',occurredAt:new Date(now-offset).toISOString(),realizedPnl:side==='buy'?'0':'-0.4'};db.prepare('INSERT INTO exchange_executions VALUES(?,?,?,?,?,?)').run('a','linear',f.symbol,id,f.occurredAt,JSON.stringify(f));}
 const time=Math.floor(now/1000)-120,desk=new RiskDesk(db,{list:()=>[],sync:async()=>{throw new Error('No network');}});
 saveSignalEvents(db,{provider:'binance',symbol:'BTCUSDT',timeframe:'M15',confirmation:'M5',events:[{id:'smoke-entry',strategyId:'ict2',analyzerId:'ict2',stage:'entry',time,zone:{id:'z',low:100,high:105,direction:'buy',knownAt:time-900},touchedAt:time-600,sweptAt:time-300,completedAt:time-60,entry:110,stopLoss:94,takeProfit:142,liquidity:95,structure:108}]},now,b=>desk.recorded(b));
 db.close();globalThis.fetch=async()=>{throw new Error('Network disabled for synthetic risk smoke');};await import(${url('dist-electron/electron/main.js')});
 `);
 app=await electron.launch({args:[bootstrap],cwd:root,env,timeout:30000});const page=await app.firstWindow(),errors=[];page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
 await page.getByRole('heading',{level:1}).waitFor();await page.locator('[data-destination="dashboard"]').click();await page.getByTestId('workspace-section-tabs').getByRole('button',{name:'Защита счетов',exact:true}).click();
 await page.getByTestId('risk-desk').waitFor();const cards=page.getByTestId('protected-account');await cards.filter({hasText:'Binance A'}).waitFor();assert.equal(await cards.count(),2);
 const binance=cards.filter({hasText:'Binance A'});await binance.getByText('Неизвестно',{exact:true}).waitFor();await binance.getByTestId('protection-enable').check();await binance.getByRole('button',{name:'Сохранить',exact:true}).click();await page.getByTestId('protection-banner').waitFor();
 const gate=await page.evaluate(()=>window.desktop.invoke('risk:gate'));assert.ok(gate.ok&&gate.value.blocked);assert.deepEqual(gate.value.accounts,['exchange:a:USDT']);
 await page.screenshot({path:'.artifacts/risk-protection.png',fullPage:true});
 await page.getByTestId('risk-tab-compare').click();const form=page.getByTestId('risk-link-form');await form.locator('summary').click();await form.getByRole('combobox').nth(0).selectOption('a');
 const snap=await page.evaluate(()=>window.desktop.invoke('risk:snapshot'));assert.ok(snap.ok);assert.equal(snap.value.signals.length,1);await form.getByRole('combobox').nth(1).selectOption(snap.value.signals[0].id);
 await form.getByRole('checkbox').nth(4).waitFor();for(const box of await form.getByRole('checkbox').all())await box.check();await form.getByRole('button',{name:'Связать выбранное',exact:true}).click();
 await page.getByTestId('risk-comparison').waitFor();const linked=await page.evaluate(()=>window.desktop.invoke('risk:snapshot'));assert.ok(linked.ok);assert.equal(linked.value.comparisons.length,1);assert.ok(Math.abs(linked.value.comparisons[0].net+.45)<1e-9);
 await page.getByTestId('risk-tab-statistics').click();await page.getByTestId('risk-statistics').waitFor();await page.getByTestId('risk-statistics').getByText('Малая выборка (<30); без рейтинга надёжности',{exact:true}).waitFor();
 await page.screenshot({path:'.artifacts/risk-statistics.png',fullPage:true});
 await page.locator('[data-destination="settings"]').click();await page.locator('#language:enabled').waitFor();await page.locator('#language').selectOption('kk');await page.locator('[data-destination="dashboard"]').click();await page.getByTestId('workspace-section-tabs').getByRole('button',{name:'Шотты қорғау',exact:true}).click();await page.getByTestId('risk-tab-statistics').click();await page.getByTestId('risk-tab-statistics').getByText('Стратегия нәтижелері',{exact:true}).waitFor();
 await page.screenshot({path:'.artifacts/risk-statistics-kk.png',fullPage:true});
 await page.getByTestId('risk-tab-signals').click();await page.getByTestId('risk-desk').getByText('Белсенді',{exact:true}).waitFor();
 const result=await page.evaluate(()=>window.desktop.invoke('risk:observe',{provider:'binance',symbol:'BTCUSDT',timeframe:'M5',price:93,barTime:Math.floor(Date.now()/1000)-300,closed:[]}));assert.ok(result.ok);
 await page.getByTestId('risk-desk').getByRole('button',{name:'Жаңарту',exact:true}).click();await page.getByTestId('risk-desk').getByText('Жарамсыз',{exact:true}).waitFor();
 assert.deepEqual(errors,[]);console.log('Risk desk smoke passed: isolated Binance/manual accounts, unknown stops, saved daily limit and gate, fill/funding linking, net statistics, KK interface and persistent invalidation. No live API or Telegram calls.');
 // Confirm saved linkage and latch survive the actual application restart.
 await app.close();app=undefined;
 const restart=path.join(profile,'restart.mjs');await writeFile(restart,`globalThis.fetch=async()=>{throw new Error('No network');};await import(${url('dist-electron/electron/main.js')});`);app=await electron.launch({args:[restart],cwd:root,env,timeout:30000});const again=await app.firstWindow();await again.getByRole('heading',{level:1}).waitFor();const restored=await again.evaluate(()=>window.desktop.invoke('risk:snapshot'));assert.ok(restored.ok);assert.equal(restored.value.comparisons.length,1);assert.ok(restored.value.gate.blocked);console.log('Risk desk restart persistence passed.');
}finally{if(app)await app.close();assert.equal(path.dirname(profile),os.tmpdir());assert.ok(path.basename(profile).startsWith('traderapp-risk-desk-'));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}

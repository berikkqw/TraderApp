import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
const root=process.cwd(),profile=await mkdtemp(path.join(os.tmpdir(),'traderapp-portfolio-smoke-'));
const env={...process.env,TRADERAPP_USER_DATA:profile};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
const moduleUrl=p=>JSON.stringify(pathToFileURL(path.join(root,p)).href);
const bootstrap=path.join(profile,'bootstrap.mjs');let app;
try{
 await writeFile(bootstrap,`
 import {openDatabase} from ${moduleUrl('dist-electron/electron/db.js')};
 import {createAccount} from ${moduleUrl('dist-electron/electron/accounts.js')};
 const db=openDatabase(${JSON.stringify(path.join(profile,'traderapp.sqlite'))});
 const at=new Date(Date.now()-60000).toISOString();
 const manual=createAccount(db,{name:'Manual USD',broker:'Manual',currency:'USD',type:'real',startingBalanceMinor:500000}).account;
 db.prepare("INSERT INTO trades(id,account_id,symbol,side,volume,entry_price,status,pnl_minor,opened_at,closed_at,created_at,updated_at) VALUES('trade',?,'EURUSD','buy',1,1.1,'closed',2500,?,?,?,?)").run(manual.id,at,at,at,at);
 for(const [id,name,pnl] of [['binance-a','Binance A','10'],['binance-b','Binance B','-4']]){
 const snapshot={balances:[{asset:'USDT',walletBalance:'50',available:'50',locked:'0',equity:null,usdValue:null,borrowed:null}],positions:[{symbol:'BTCUSDT',category:'linear',positionIndex:0,side:'buy',quantity:'0.01',entryPrice:'60000',markPrice:'60100',unrealizedPnl:'1',pnlAsset:'USDT',stopLoss:null,takeProfit:null}],futures:{balances:[{asset:'USDT',walletBalance:'100',available:'90',equity:'101',usdValue:null,borrowed:null,locked:null}],income:[],truncated:false},totalEquityUsd:null,totalWalletBalanceUsd:null,warnings:[],historyFrom:at,historyTo:at};
 for(const asset of ['BFUSD','BNB','BTC','RWUSD','USD1','USDC','FDUSD','LDUSDT','ETH'])snapshot.futures.balances.push({asset,walletBalance:'0.00000000',available:'0',equity:'0.00000000',usdValue:null,borrowed:null,locked:null});
 db.prepare("INSERT INTO exchange_connections VALUES(?,?,?,'global',?,NULL,?,?,30,?,'connected',NULL,?,?,?)").run(id,name,'binance',id,JSON.stringify(['BTCUSDT']),JSON.stringify(['spot','linear']),JSON.stringify(snapshot),at,at,at);
 for(const [type,amount] of [['REALIZED_PNL',pnl],['COMMISSION','-1'],['FUNDING_FEE','-0.2'],['TRANSFER','200']]){const item={type,amount,externalId:type,asset:'USDT',symbol:'BTCUSDT',occurredAt:at};db.prepare('INSERT INTO exchange_income VALUES(?,?,?,?,?)').run(id,type,type,at,JSON.stringify(item));}
 for(const category of ['spot','linear']){const e={externalId:'1',orderId:'1',category,symbol:'BTCUSDT',side:'buy',price:'60000',quantity:'0.01',value:'600',fee:'1',feeAsset:'USDT',occurredAt:at,realizedPnl:'10'};db.prepare('INSERT INTO exchange_executions VALUES(?,?,?,?,?,?)').run(id,category,e.symbol,e.externalId,at,JSON.stringify(e));}
 }
 db.close();globalThis.fetch=async()=>{throw new Error('Network disabled for synthetic portfolio smoke');};
 await import(${moduleUrl('dist-electron/electron/main.js')});
 `);
 app=await electron.launch({args:[bootstrap],cwd:root,env,timeout:30000});const page=await app.firstWindow();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.getByTestId('overview-exchange-binance-a').waitFor();
 await page.getByTestId('overview-exchange-binance-a').click();const panel=page.getByTestId('exchange-analytics');await panel.waitFor();
 assert.equal(await panel.getAttribute('data-connection-id'),'binance-a');await panel.getByText('8.8 USDT',{exact:true}).waitFor();assert.equal(await panel.getByText('-5.2 USDT',{exact:true}).count(),0);
 const cards=page.getByTestId('all-accounts');
 for(const card of await cards.locator('.account-summary-card').all())assert.ok((await card.boundingBox()).height<175,'Account selectors must stay compact');
 assert.ok(!(await page.getByTestId('overview-exchange-binance-a').innerText()).includes('BFUSD'),'Zero-asset rows stay out of the compact card');
 await cards.screenshot({path:'.artifacts/overview-compact-accounts.png'});
 const snapshot=await page.evaluate(()=>window.desktop.invoke('dashboard:portfolio',{range:'today'}));assert.ok(snapshot.ok);assert.equal(snapshot.value.manual[0].pnlMinor,2500);assert.equal(snapshot.value.exchanges.length,2);
 // Card and topbar selection must agree; exchange data never enters the manual ledger.
 await page.getByTestId('topbar-account').selectOption('exchange:binance-b');await panel.getByText('-5.2 USDT',{exact:true}).waitFor();assert.equal(await panel.getAttribute('data-connection-id'),'binance-b');
 await page.getByTestId('overview-exchange-binance-a').click();await panel.getByText('8.8 USDT',{exact:true}).waitFor();
 await mkdir('.artifacts',{recursive:true});await panel.scrollIntoViewIfNeeded();await page.screenshot({path:'.artifacts/overview-binance.png',fullPage:true});
 await panel.getByRole('combobox',{name:'Рынок',exact:true}).selectOption('spot');assert.equal(await page.getByTestId('exchange-rings').count(),0);await panel.getByText('600 USDT',{exact:true}).waitFor();
 await page.getByTestId('topbar-account').selectOption({label:'Manual USD'});await page.getByTestId('journal-dashboard').waitFor();assert.equal(await panel.count(),0);await page.getByTestId('dashboard-total-pnl').waitFor();
 await page.getByTestId('journal-dashboard').scrollIntoViewIfNeeded();await page.screenshot({path:'.artifacts/overview-manual.png',fullPage:true});
 assert.deepEqual(errors,[]);console.log('Portfolio smoke passed: separate Binance A/B and manual accounts, card/topbar selection, net P&L, Spot distinction, real chart rendering. Synthetic data only.');
}finally{if(app)await app.close();assert.equal(path.dirname(profile),os.tmpdir());assert.ok(path.basename(profile).startsWith('traderapp-portfolio-smoke-'));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}

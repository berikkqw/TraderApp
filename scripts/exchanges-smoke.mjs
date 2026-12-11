import assert from 'node:assert/strict';
import { mkdtemp, readFile, mkdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
const root=process.cwd();const profile=await mkdtemp(path.join(os.tmpdir(),'traderapp-exchanges-smoke-'));
const ru=JSON.parse(await readFile('src/i18n/ru.json','utf8'));const hub=JSON.parse(await readFile('src/i18n/accountHub.ru.json','utf8'));
const env={...process.env,TRADERAPP_USER_DATA:profile,TRADERAPP_PYTHON:path.join(profile,'missing-python.exe')};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
let app;const errors=[];
const bootstrap=path.join(profile,'exchange-bootstrap.mjs');
async function launch(){app=await electron.launch({args:[bootstrap],cwd:root,env,timeout:30000});const page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.getByRole('navigation').waitFor();return page;}
function installExchangeTransport(){
   globalThis.__exchangeRequests=[];globalThis.__rejectUsdM=true;
   globalThis.fetch=async(target,options)=>{
     const url=new URL(String(target));if(options.method!=='GET'||options.redirect!=='error')throw new Error('Must be read only');
     globalThis.__exchangeRequests.push({host:url.host,path:url.pathname,method:options.method});
     const response=data=>new Response(JSON.stringify(data));const now=Date.now()-60000;
     if(url.host==='api.binance.com'){
       if(url.pathname.endsWith('apiRestrictions'))return response({enableReading:true,enableWithdrawals:false,enableSpotAndMarginTrading:false,enableInternalTransfer:false,enableFutures:false});
       if(url.pathname==='/api/v3/account')return response({uid:12345,balances:[{asset:'BTC',free:'0.123456789123456789',locked:'0.000000000000000001'},{asset:'USDT',free:'1500.25',locked:'0'}]});
       if(url.pathname==='/api/v3/myTrades')return response(Array.from({length:30},(_,i)=>({id:1000+i,orderId:2000+i,symbol:'BTCUSDT',isBuyer:i%2===0,price:'65000.1234',qty:'0.001',quoteQty:'65.0001234',commission:'0.00001',commissionAsset:'BTC',time:now-i*1000})));
     }
     if(url.host==='fapi.binance.com'){
 if(globalThis.__rejectUsdM)return new Response(JSON.stringify({code:-2015,msg:'Invalid API-key, IP, or permissions for action.'}),{status:401});
 if(url.pathname==='/fapi/v3/account')return response({assets:[{asset:'USDT',walletBalance:'2450.75',availableBalance:'2300',marginBalance:'2475.75'}]});
 if(url.pathname==='/fapi/v3/positionRisk')return response([{symbol:'BTCUSDT',positionSide:'BOTH',positionAmt:'0.01',entryPrice:'60000',markPrice:'62500',unRealizedProfit:'25',marginAsset:'USDT'}]);
 if(url.pathname==='/fapi/v1/income')return response([{tranId:777,incomeType:'FUNDING_FEE',asset:'USDT',income:'-0.25',symbol:'BTCUSDT',time:now}]);
 if(url.pathname==='/fapi/v1/userTrades')return response([]);
}
if(url.host==='api.bybit.kz'){
       if(url.pathname.endsWith('query-api'))return response({retCode:0,result:{readOnly:1,userID:67890}});
       if(url.pathname.endsWith('wallet-balance'))return response({retCode:0,result:{list:[{accountType:'UNIFIED',totalEquity:'2045.123456',totalWalletBalance:'2000.5',coin:[{coin:'USDT',walletBalance:'2000.5',equity:'2045.123456',locked:'0',usdValue:'2045.123456',borrowAmount:'10.00000001'}]}]}});
       if(url.pathname.endsWith('position/list'))return response({retCode:0,result:{category:'linear',list:url.searchParams.get('settleCoin')==='USDT'?[{symbol:'BTCUSDT',side:'Buy',size:'0.0123456789',avgPrice:'63000.25',markPrice:'64000.75',unrealisedPnl:'12.35185173945',positionIdx:0,stopLoss:'61000',takeProfit:'67000'}]:[],nextPageCursor:''}});
       if(url.pathname.endsWith('execution/list'))return response({retCode:0,result:{category:url.searchParams.get('category'),list:[{execId:'bybit-fill-1',orderId:'bybit-order-1',symbol:'BTCUSDT',side:'Sell',execPrice:'65000',execQty:'0.002',execValue:'130',execFee:'0.01',feeCurrency:'USDT',execTime:String(now),execType:'Trade'}],nextPageCursor:''}});
     }
     throw new Error('Unexpected endpoint');
   };
}
try{
 await writeFile(bootstrap,`(${installExchangeTransport.toString()})();\nawait import(${JSON.stringify(pathToFileURL(path.join(root,'dist-electron/electron/main.js')).href)});\n`);
 let page=await launch();
 await page.locator('[data-destination="dashboard"]').click();await page.getByTestId('workspace-section-tabs').getByRole('button',{name:ru.navigation.accounts,exact:true}).click();
 
 await page.getByTestId('account-hub').waitFor();
 for (const provider of ['binance','bybit']) assert.equal(await page.getByTestId('provider-'+provider).isVisible(),true);
 assert.equal(await page.getByTestId('account-form').count(),0);
 async function connect(provider){
   await page.getByTestId('provider-'+provider).click();const panel=page.getByTestId('exchange-panel');
   await panel.getByRole('button',{name:hub.addAccount,exact:true}).first().click();const dialog=page.getByTestId('exchange-connect-dialog');
   await dialog.locator('#exchange-key').fill('synthetic-api-key');await dialog.locator('#exchange-secret').fill('synthetic-api-secret');await dialog.locator('#exchange-days').fill('1');
   if(provider==='binance'){await dialog.locator('#exchange-symbols').fill('BTCUSDT');}else {await dialog.locator('#exchange-region').selectOption('kazakhstan');await dialog.getByRole('checkbox',{name:'linear',exact:true}).check();}
   await dialog.getByRole('button',{name:ru.broker.testConnection,exact:true}).click();await page.getByTestId('exchange-tested').waitFor();
   await dialog.getByRole('button',{name:hub.saveConnection,exact:true}).click();await dialog.waitFor({state:'hidden'});await panel.getByText(hub.executionHistory,{exact:true}).waitFor();return panel;
 }
 let panel=await connect('binance');await panel.getByText('0.123456789123456790',{exact:true}).waitFor();
 await panel.getByTestId('enable-usdm').click();await panel.getByTestId('usdm-error').waitFor();
 assert.ok(await panel.getByTestId('usdm-error').getByText(hub.errors.EXCHANGE_FUTURES_AUTH,{exact:true}).isVisible());
 let failed=await page.evaluate(()=>window.desktop.invoke('exchange:list',undefined));
 assert.deepEqual(failed.data[0].categories,['spot']);assert.equal(failed.data[0].futures,undefined);assert.equal(failed.data[0].futuresError,'EXCHANGE_FUTURES_AUTH');
 await page.locator('[data-destination="dashboard"]').click();await page.getByTestId('workspace-section-tabs').getByRole('button',{name:ru.navigation.accounts,exact:true}).click();await page.getByTestId('provider-binance').click();
 await page.getByTestId('usdm-error').waitFor();await page.getByTestId('usdm-reconnect').click();
 const recovery=page.getByTestId('exchange-connect-dialog');assert.equal(await recovery.getByRole('checkbox',{name:'USD-M Futures',exact:true}).isChecked(),true);
 await recovery.locator('#exchange-key').fill('synthetic-rotated-key');await recovery.locator('#exchange-secret').fill('synthetic-rotated-secret');
 await recovery.getByRole('button',{name:ru.broker.testConnection,exact:true}).click();await recovery.getByRole('alert').waitFor();assert.equal(await recovery.getByTestId('exchange-tested').count(),0);
 await mkdir('.artifacts',{recursive:true});await page.screenshot({path:'.artifacts/usdm-access-error.png',fullPage:true});
 await app.evaluate(()=>{globalThis.__rejectUsdM=false;});
 await recovery.getByRole('button',{name:ru.broker.testConnection,exact:true}).click();await recovery.getByText(hub.futuresVerified,{exact:true}).waitFor();
 await recovery.getByRole('checkbox',{name:'USD-M Futures',exact:true}).uncheck();assert.equal(await recovery.getByTestId('exchange-tested').count(),0);
 await recovery.getByRole('checkbox',{name:'USD-M Futures',exact:true}).check();await recovery.getByRole('button',{name:ru.broker.testConnection,exact:true}).click();await recovery.getByText(hub.futuresVerified,{exact:true}).waitFor();
 await recovery.getByRole('button',{name:hub.saveConnection,exact:true}).click();await recovery.waitFor({state:'hidden'});
 assert.equal(await page.getByTestId('usdm-error').count(),0);
 await page.getByTestId('binance-futures').getByText('2450.75',{exact:true}).waitFor();await panel.getByText('25 USDT',{exact:true}).waitFor();
 let history=panel.locator('.prism-card').filter({has:page.getByText(hub.executionHistory,{exact:true})});
 async function historyRows(count){await page.waitForFunction(({heading,count})=>[...document.querySelectorAll('[data-testid="exchange-panel"] .prism-card')].find(card=>card.querySelector('h3')?.textContent===heading)?.querySelectorAll('tbody tr').length===count,{heading:hub.executionHistory,count});}
 await historyRows(25);await history.getByRole('button',{name:hub.next,exact:true}).click();await historyRows(5);
 await panel.getByRole('button',{name:ru.broker.syncNow,exact:true}).click();await historyRows(25);
 let result=await page.evaluate(()=>window.desktop.invoke('exchange:list',undefined));assert.equal(result.ok,true);assert.equal(result.data[0].executionCount,30);assert.ok(!JSON.stringify(result).includes('synthetic-api'));
 await mkdir('.artifacts',{recursive:true});await page.screenshot({path:'.artifacts/portfolio-binance-night.png',fullPage:true});
 await panel.getByText(hub.wallet,{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'.artifacts/portfolio-binance-wallet-night.png',fullPage:true});
 panel=await connect('bybit');await panel.getByText('2045.123456 USD',{exact:true}).waitFor();await panel.getByText('10.00000001',{exact:true}).waitFor();
 result=await page.evaluate(()=>window.desktop.invoke('exchange:list',undefined));assert.equal(result.data.length,2);assert.equal(result.data.find(c=>c.provider==='bybit').executionCount,2);
 assert.equal(result.data.find(c=>c.provider==='bybit').positions[0].quantity,'0.0123456789');await panel.getByText('12.35185173945 USDT',{exact:true}).waitFor();
 await page.screenshot({path:'.artifacts/portfolio-bybit-night.png',fullPage:true});
 await panel.getByText(hub.wallet,{exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:'.artifacts/portfolio-bybit-wallet-night.png',fullPage:true});
 await page.getByTestId('account-journal').click();
 await page.getByTestId('totals-real').waitFor();
 assert.equal(await page.getByTestId('exchange-panel').count(),0);
 const retained=await page.evaluate(()=>window.desktop.invoke('exchange:list',undefined));
 assert.equal(retained.data.length,2);assert.ok(retained.data.every(c=>c.hasCredentials));
 await page.getByTestId('provider-bybit').click();
 await page.getByTestId('exchange-panel').getByText('2045.123456 USD',{exact:true}).waitFor();
 const requests=await app.evaluate(()=>globalThis.__exchangeRequests);assert.ok(requests.some(r=>r.host==='api.bybit.kz'));assert.ok(requests.every(r=>r.method==='GET'));
 await app.close();app=null;page=await launch();
 result=await page.evaluate(()=>window.desktop.invoke('exchange:list',undefined));assert.equal(result.data.length,2);assert.equal(result.data.find(c=>c.provider==='binance').executionCount,30);
 await page.locator('[data-destination="dashboard"]').click();await page.getByTestId('workspace-section-tabs').getByRole('button',{name:ru.navigation.accounts,exact:true}).click();
 await page.getByTestId('provider-binance').click();panel=page.getByTestId('exchange-panel');await panel.getByText('0.123456789123456790',{exact:true}).waitFor();
 await panel.getByRole('button',{name:ru.broker.disconnect,exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:hub.confirm,exact:true}).click();await page.getByRole('dialog').waitFor({state:'hidden'});
 result=await page.evaluate(()=>window.desktop.invoke('exchange:list',undefined));assert.equal(result.data.find(c=>c.provider==='binance').hasCredentials,false);assert.equal(result.data.find(c=>c.provider==='binance').executionCount,30);
 assert.deepEqual(errors,[]);console.log('Account hub smoke passed: Binance/Bybit typed IPC connect, exact balances, read-only requests, 25-row paging after sync, dedupe, restart persistence, disconnect retains history. Synthetic data only.');
}finally{if(app)await app.close();assert.equal(path.dirname(profile),os.tmpdir());assert.ok(path.basename(profile).startsWith('traderapp-exchanges-smoke-'));await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}

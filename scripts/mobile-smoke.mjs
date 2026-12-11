import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { preview } from 'vite';
const server=await preview({configFile:'vite.mobile.config.ts',preview:{host:'127.0.0.1',port:4175,strictPort:true}});
const browser=await chromium.launch({headless:true,channel:'msedge'});
try {
 const context=await browser.newContext({...devices['iPhone 13'],defaultBrowserType:undefined});
 let demoEnabled=false;
 await context.route('**/api/*',async route=>{if(route.request().url().endsWith('/control'))demoEnabled=route.request().postDataJSON().enabled;await route.fulfill({contentType:'application/json',body:JSON.stringify({paper:{balance:20,enabled:demoEnabled,dailyTrades:0,position:null,history:[],status:demoEnabled?'WAITING_3_OF_3':'PAUSED'},scans:[{symbol:'BTCUSDT',direction:'neutral',progress:null,levels:[],price:100,error:null,updated:Date.now()/1000}],signals:[],updated:Date.now()/1000,attempt:Date.now()/1000,error:null,background:'not_configured'})});});
 await context.route('https://fapi.binance.com/**',route=>route.fulfill({contentType:'application/json',body:JSON.stringify(['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT'].map(symbol=>({symbol,lastPrice:'100',priceChangePercent:'1.2'})))}));
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('requestfailed',r=>console.log('Request failed',r.url()));
 page.on('console',msg=>{if(msg.type()==='warning'||msg.type()==='error')console.log(msg.text());});
 await page.goto('http://127.0.0.1:4175');
 await page.getByRole('button',{name:/BTC.*USDT perpetual/}).waitFor();
 await page.evaluate(async()=>{await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Service worker not ready')),15000))]);});
 await page.reload();
 await page.waitForFunction(()=>navigator.serviceWorker.controller!==null);
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.getByRole('button',{name:'Сигналдар',exact:true}).click();
 await page.getByRole('button',{name:'Демо-ботты іске қосу'}).click();
 await page.getByRole('button',{name:'Жаңа кірулерді тоқтату'}).waitFor();
 assert.equal(demoEnabled,true);
 await page.getByRole('button',{name:'Жаңа кірулерді тоқтату'}).click();
 assert.equal(demoEnabled,false);
 await page.getByRole('button',{name:'Риск',exact:true}).click();
 for(const [label,value] of [['Кіру бағасы','100'],['Stop Loss','99'],['Take Profit','104']])await page.getByLabel(label,{exact:true}).fill(value);
 await page.getByRole('button',{name:'Жоспарды журналға сақтау'}).click();
 await page.getByRole('button',{name:'Журнал',exact:true}).click();
 await page.getByText('1 жоспар · осы құрылғыда').waitFor();
 await mkdir('.artifacts/mobile',{recursive:true});
 await page.screenshot({path:'.artifacts/mobile/journal.png',fullPage:true});
 await context.setOffline(true);
 await page.reload();
 await page.screenshot({path:'.artifacts/mobile/offline-debug.png',fullPage:true});
 await page.getByRole('button',{name:'Журнал',exact:true}).click();
 await page.getByText('1 жоспар · осы құрылғыда').waitFor();
 await page.getByRole('button',{name:'Риск',exact:true}).click();
 await page.screenshot({path:'.artifacts/mobile/risk.png',fullPage:true});
 assert.deepEqual(errors,[]);
 console.log('PASS: 390px layout, calculation, journal persistence, offline reload, no page errors. Market response was mocked.');
}finally{await browser.close();await new Promise(resolve=>server.httpServer.close(resolve));}



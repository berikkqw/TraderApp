// Read-only, opt-in diagnostic. Never prints credentials, request URLs or raw provider messages.
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
const root=process.cwd(),profile=await mkdtemp(path.join(os.tmpdir(),'traderapp-forex-check-'));
const bootstrap=path.join(profile,'check.mjs');
await writeFile(bootstrap,`
import {app,safeStorage} from 'electron';
import path from 'node:path';
import Database from ${JSON.stringify(pathToFileURL(path.join(root,'node_modules/better-sqlite3/lib/index.js')).href)};
import {readForexApiKey} from ${JSON.stringify(pathToFileURL(path.join(root,'dist-electron/electron/charts.js')).href)};
import {ForexProvider} from ${JSON.stringify(pathToFileURL(path.join(root,'dist-electron/electron/market-data/forex.js')).href)};
app.setName('TraderApp');
// safeStorage must read the same Windows encryption context as the desktop app.
// This diagnostic creates no browser session/window and opens the database read-only.
app.setPath('userData',path.join(process.env.APPDATA,'TraderApp'));
globalThis.__diagnostic=app.whenReady().then(async()=>{
 const db=new Database(path.join(process.env.APPDATA,'TraderApp','traderapp.sqlite'),{readonly:true});
 try{
  const key=readForexApiKey(db,{available:()=>safeStorage.isEncryptionAvailable(),decrypt:b=>safeStorage.decryptString(b),encrypt:()=>{throw Error('READ_ONLY');}});
  if(!key)return {configured:false};
  const rows=[];
  const provider=new ForexProvider(()=>key,{fetch:async(url,options)=>{
   const response=await fetch(url,options);const payload=await response.clone().json().catch(()=>({}));
   const message=String(payload.message??'').toLowerCase();
   rows.push({http:response.status,code:payload.code??null,category:message.includes('credit')||message.includes('limit')?'quota':message.includes('date')?'date':message.includes('api key')?'key':message.includes('plan')||message.includes('access')?'access':payload.status==='error'?'provider_error':'ok'});
   return response;
  }});
  for(const interval of ['M1','M15']){
   try{const to=Math.floor(Date.now()/1000),candles=await provider.getHistoricalCandles('EURUSD',interval,to-(interval==='M1'?60:900)*500,to);rows.push({interval,candles:candles.length,last:candles.at(-1)?.time??null});}
   catch(e){rows.push({interval,error:['API_KEY_REQUIRED','NETWORK_ERROR','PROVIDER_UNAVAILABLE','INVALID_RESPONSE','RATE_LIMITED','DAILY_LIMIT_REACHED','FOREX_ACCESS_DENIED'].includes(e.message)?e.message:'FAILED'});}
  }
  return {configured:true,rows};
 }finally{db.close();}
});
`);
const env={...process.env};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
const app=await electron.launch({args:[bootstrap],env,cwd:root});
try{console.log(JSON.stringify(await app.evaluate(()=>globalThis.__diagnostic)));}finally{await app.close();}

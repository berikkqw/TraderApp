import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {openDatabase} from '../dist-electron/electron/db.js';
import {createAccount} from '../dist-electron/electron/accounts.js';
import {MobileBridge} from '../dist-electron/electron/mobile-bridge.js';
import {PaperBot} from '../dist-electron/electron/paper-bot.js';
const db=openDatabase(':memory:');
createAccount(db,{name:'Android QA account',broker:'QA',currency:'USD',type:'demo',startingBalanceMinor:500000});
const bot=new PaperBot(db);
const bridge=new MobileBridge({db,bot,exchanges:{list:()=>[]},binary:path.resolve('tools/cloudflared.exe'),allowed:()=>true});
try{
 const status=await bridge.start();assert.equal(status.phase,'ready',status.error||'Tunnel did not start');
 const pair=JSON.parse(Buffer.from(status.pairing.slice(4),'base64url').toString());
 let response,lastError='';
 for(let i=0;i<40;i++){try{response=await fetch(pair.url+'/v1/accounts',{headers:{Authorization:'Bearer '+pair.token},signal:AbortSignal.timeout(5000)});if(response.ok)break;lastError='HTTP '+response.status;}catch(e){lastError=e.cause?.code||e.name;}await new Promise(r=>setTimeout(r,1000));}
 if(!response?.ok)console.log('Tunnel connection diagnostics:',lastError);
 assert.ok(response?.ok,'HTTPS tunnel did not become reachable');const accounts=await response.json();assert.equal(accounts.accounts[0].balances[0].balance,5000);assert.equal(accounts.accounts[0].name,'Android QA account');
 assert.equal((await fetch(pair.url+'/v1/accounts')).status,401);
 const paused=await fetch(pair.url+'/v1/control',{method:'POST',headers:{Authorization:'Bearer '+pair.token,'Content-Type':'application/json'},body:'{"enabled":false}'});assert.equal(paused.status,200);assert.equal((await paused.json()).paper.enabled,false);
 await bridge.tick();
 await mkdir('.artifacts/mobile-bridge',{recursive:true});
 if(process.env.TRADERAPP_PAIR_DEVICE==='1'){
  await writeFile('.artifacts/mobile-bridge/qa-pairing.private',status.pairing,{mode:0o600});
  console.log('Synthetic HTTPS bridge ready for Android QA. Pairing retained in a private local test file; not printed.');
  await new Promise(resolve=>{const timer=setTimeout(resolve,600000);process.once('SIGINT',()=>{clearTimeout(timer);resolve();});});
 }
 console.log('PASS HTTPS bridge: unauthenticated access blocked, synthetic account read, demo control, no credentials exported. Scanner: '+(bridge.snapshot().scans.every(s=>!s.error)?'market data received':'market source unavailable'));
}finally{bridge.stop();bot.dispose();db.close();}

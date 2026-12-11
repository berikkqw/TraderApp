import {spawn} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import path from 'node:path';
const root=path.resolve('.artifacts/standalone-test-'+Date.now());await mkdir(root,{recursive:true});
await writeFile(path.join(root,'worker.mjs'),`export default {async fetch(request,env){const stored=await env.BUCKET.get('state');if(!stored)await env.BUCKET.put('state',JSON.stringify({balance:20}),{onlyIf:{etagDoesNotMatch:'*'}});return Response.json({paper:{balance:20},identity:request.headers.get('oai-authenticated-user-id')});}};`);
const password=randomBytes(24).toString('hex');
const child=spawn(process.execPath,['scripts/mobile-standalone.mjs'],{windowsHide:true,env:{...process.env,APP_ORIGIN:'https://trader.test',ADMIN_PASSWORD:password,PORT:'8788',WORKER_FILE:path.join(root,'worker.mjs'),DATA_DIR:path.join(root,'data')},stdio:['ignore','pipe','pipe']});
try{
 await new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(new Error('Startup timeout')),10000);child.stdout.once('data',()=>{clearTimeout(timer);resolve();});child.once('exit',()=>{clearTimeout(timer);reject(new Error('Server exited'));});});
 const base='http://127.0.0.1:8788';
 assert.equal((await fetch(base+'/api/status',{headers:{'oai-authenticated-user-id':'spoof'}})).status,401);
 assert.equal((await fetch(base+'/login',{method:'POST',body:'password=x',headers:{origin:'https://evil.test'}})).status,403);
 const login=await fetch(base+'/login',{method:'POST',redirect:'manual',body:new URLSearchParams({password}),headers:{origin:'https://trader.test'}});
 assert.equal(login.status,303);const cookie=login.headers.get('set-cookie');assert.match(cookie,/HttpOnly; Secure; SameSite=Strict/);
 const response=await fetch(base+'/api/status',{headers:{cookie:cookie.split(';')[0]}});assert.equal(response.status,200);
 const data=await response.json();assert.equal(data.paper.balance,20);assert.equal(data.identity,'owner');assert.equal(data.background,'node_interval');
 console.log('PASS: standalone password login, anti-spoofing, CSRF, secure session and background status; no exchange network used.');
}finally{child.kill();}

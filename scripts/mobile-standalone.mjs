// Optional single-process Node host. No real exchange orders or API keys.
import http from 'node:http';
import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {randomBytes,scryptSync,timingSafeEqual} from 'node:crypto';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const origin=process.env.APP_ORIGIN,password=process.env.ADMIN_PASSWORD;
if(!origin||!/^https:\/\/[^/]+$/.test(origin)||!password||password.length<16)throw new Error('Set HTTPS APP_ORIGIN and ADMIN_PASSWORD (at least 16 characters).');
const port=Number(process.env.PORT||8787);
if(!Number.isInteger(port)||port<1024||port>65535)throw new Error('Invalid PORT');
const {default:worker}=await import(pathToFileURL(path.resolve(process.env.WORKER_FILE||'worker.mjs')).href);
const folder=path.resolve(process.env.DATA_DIR||'./data');await mkdir(folder,{recursive:true});
const stateFile=path.join(folder,'state.json');
let stored=null;
try{stored=JSON.parse(await readFile(stateFile,'utf8'));if(typeof stored.etag!=='string'||typeof stored.body!=='string')throw new Error('Invalid persisted state');JSON.parse(stored.body);}catch(e){if(e.code!=='ENOENT')throw e;}
let serial=Promise.resolve();
const bucket={async get(){await serial;const snapshot=stored;return snapshot?{etag:snapshot.etag,json:async()=>JSON.parse(snapshot.body)}:null;},put(_key,body,{onlyIf}){
 const task=serial.then(async()=>{if(onlyIf.etagMatches!==undefined&&onlyIf.etagMatches!==stored?.etag)return null;if(onlyIf.etagDoesNotMatch==='*'&&stored)return null;
 const next={etag:randomBytes(16).toString('hex'),body};await writeFile(stateFile+'.tmp',JSON.stringify(next),{mode:0o600});await rename(stateFile+'.tmp',stateFile);stored=next;return {etag:next.etag};});serial=task.then(()=>undefined,()=>undefined);return task;
}};
const salt=randomBytes(16),hash=scryptSync(password,salt,32),sessions=new Map();
let attempts=0,attemptWindow=Date.now();
const login='<!doctype html><html lang="kk"><meta name="viewport" content="width=device-width, initial-scale=1"><meta charset="utf-8"><title>TraderApp — кіру</title><body style="background:#101214;color:#eee;font:18px system-ui;max-width:420px;margin:15vh auto;padding:24px"><h1>TraderApp</h1><p>Жеке демо сервер</p><form method="post" action="/login"><label>Құпиясөз<input name="password" type="password" required autocomplete="current-password" style="display:block;font-size:18px;width:100%;margin:16px 0;padding:12px;box-sizing:border-box"></label><button style="padding:12px;font-size:18px">Кіру</button></form></body></html>';
const server=http.createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,origin);
  if(url.origin!==origin){res.writeHead(400).end();return;}
  if(req.method!=='GET'&&req.method!=='HEAD'&&req.headers.origin!==origin){res.writeHead(403).end('Origin denied');return;}
  let body='';for await(const chunk of req){body+=chunk;if(Buffer.byteLength(body)>2048){res.writeHead(413).end();return;}}
  if(url.pathname==='/login'){
   if(req.method==='POST'){
    if(Date.now()-attemptWindow>60000){attempts=0;attemptWindow=Date.now();}if(++attempts>5){res.writeHead(429).end('Try again in one minute');return;}
    const candidate=new URLSearchParams(body).get('password')||'';
    if(candidate.length>256||!timingSafeEqual(scryptSync(candidate,salt,32),hash)){res.writeHead(401).end('Incorrect password');return;}
    const token=randomBytes(32).toString('hex');sessions.set(token,Date.now()+86400000);attempts=0;
    res.writeHead(303,{'Location':'/','Set-Cookie':`trader_session=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=86400`,'Cache-Control':'no-store'}).end();return;
   }
   res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}).end(login);return;
  }
  const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('trader_session='))?.split('=')[1];
  if(!token||(sessions.get(token)||0)<Date.now()){
   if(url.pathname.startsWith('/api/'))res.writeHead(401,{'Content-Type':'application/json','Cache-Control':'no-store'}).end('{"error":"SIGN_IN_REQUIRED"}');
   else res.writeHead(303,{Location:'/login','Cache-Control':'no-store'}).end();return;
  }
  const headers=new Headers({'oai-authenticated-user-id':'owner'});
  for(const key of ['content-type','origin'])if(req.headers[key])headers.set(key,String(req.headers[key]));
  const response=await worker.fetch(new Request(url,{method:req.method,headers,...(req.method!=='GET'&&req.method!=='HEAD'?{body}:{} )}),{BUCKET:bucket});
  if(url.pathname.startsWith('/api/')&&response.ok){const data=await response.json();if(data.paper)data.background='node_interval';res.writeHead(response.status,{'Content-Type':'application/json','Cache-Control':'no-store'}).end(JSON.stringify(data));return;}
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));
 }catch{res.writeHead(500,{'Content-Type':'application/json'}).end('{"error":"SERVER_ERROR"}');}
});
server.requestTimeout=10000;server.headersTimeout=10000;
server.listen(port,'127.0.0.1',()=>console.log(`TraderApp demo server listening locally on port ${port}. Configure an HTTPS reverse proxy.`));
let ticking=false;
async function tick(){if(ticking)return;ticking=true;try{const r=await worker.fetch(new Request(origin+'/api/tick',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'}),{BUCKET:bucket});if(!r.ok)console.warn('Demo refresh failed',r.status);}catch{console.warn('Demo refresh failed');}finally{ticking=false;}}
const timer=setInterval(()=>{for(const [token,until] of sessions)if(until<Date.now())sessions.delete(token);void tick();},30000);void tick();
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{clearInterval(timer);server.close(()=>process.exit(0));});

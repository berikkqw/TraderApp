import {cycle,initialCloud,type CloudState} from './cloudEngine';
import assets from 'virtual:mobile-assets';
interface Stored {etag:string;json<T>():Promise<T>}
export interface Bucket {get(key:string):Promise<Stored|null>;put(key:string,value:string,options:{onlyIf:Record<string,string>}):Promise<{etag:string}|null>}
const KEY='private-demo/state-v1.json';
const json=(value:unknown,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
export function publicState(s:CloudState){return {paper:s.paper,scans:s.scans,signals:s.signals,updated:s.updated,attempt:s.attempt,error:s.error,background:'not_configured'};}
async function read(bucket:Bucket){const object=await bucket.get(KEY);return {state:object?await object.json<CloudState>():initialCloud(),etag:object?.etag};}
async function write(bucket:Bucket,s:CloudState,etag?:string){return bucket.put(KEY,JSON.stringify(s),{onlyIf:etag?{etagMatches:etag}:{etagDoesNotMatch:'*'}});}
export default {async fetch(request:Request,env:{BUCKET?:Bucket}):Promise<Response>{
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/')){
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1),asset=assets[file];
  if(!asset||!['GET','HEAD'].includes(request.method))return new Response('Not found',{status:404});
  const bytes=Uint8Array.from(atob(asset.body),c=>c.charCodeAt(0));
  return new Response(request.method==='HEAD'?null:bytes,{headers:{'Content-Type':asset.type,'Cache-Control':file.startsWith('assets/')?'private, max-age=31536000, immutable':'no-cache','X-Content-Type-Options':'nosniff'}});
 }
 if(!env.BUCKET)return json({error:'STORAGE_UNAVAILABLE'},503);
 try{
  if(request.method==='GET'&&url.pathname==='/api/status'){const {state}=await read(env.BUCKET);return json(publicState(state));}
  if(request.method!=='POST'||!['/api/tick','/api/control'].includes(url.pathname))return json({error:'NOT_FOUND'},404);
  if(request.headers.get('content-type')?.split(';')[0]!=='application/json')return json({error:'JSON_REQUIRED'},415);
  const origin=request.headers.get('origin');
  if(origin&&origin!==url.origin)return json({error:'ORIGIN_DENIED'},403);
  // Sites dispatch authenticates owner-private access. Service calls have no user
  // header and may only tick the existing configuration, never enable trading.
  if(url.pathname==='/api/control'&&!request.headers.get('oai-authenticated-user-id'))return json({error:'SIGN_IN_REQUIRED'},401);
  if(Number(request.headers.get('content-length')||0)>512)return json({error:'BODY_TOO_LARGE'},413);
  const body=await request.text();if(body.length>512)return json({error:'BODY_TOO_LARGE'},413);
  let input:{enabled?:boolean};try{input=JSON.parse(body);}catch{return json({error:'INVALID_JSON'},400);}
  if(!input||typeof input!=='object')return json({error:'INVALID_JSON'},400);
  const {state,etag}=await read(env.BUCKET);
  if(state.version!==1)return json({error:'STATE_VERSION'},503);
  if(url.pathname==='/api/control'){
   if(typeof input.enabled!=='boolean')return json({error:'INVALID_ENABLED'},400);
   state.paper.enabled=input.enabled;state.paper.status=input.enabled?'WAITING_3_OF_3':'PAUSED';
   if(!await write(env.BUCKET,state,etag))return json({error:'CONFLICT_RETRY'},409);
   return json(publicState(state));
  }
  const now=Math.floor(Date.now()/1000);
  if(now-state.attempt<25)return json(publicState(state));
  // Claim a revision before network I/O. Competing ticks are throttled; a pause
  // changes its ETag and prevents this in-flight tick from committing an entry.
  state.attempt=now;const claimed=await write(env.BUCKET,state,etag);
  if(!claimed)return json({error:'CONFLICT_RETRY'},409);
  const updated=await cycle(state,async path=>{const response=await fetch('https://fapi.binance.com'+path,{signal:AbortSignal.timeout(8000),redirect:'manual'});if(!response.ok)throw new Error(`USD_M_HTTP_${response.status}`);return response.json();},now);
  if(!await write(env.BUCKET,updated,claimed.etag))return json(publicState((await read(env.BUCKET)).state));
  return json(publicState(updated));
 }catch{return json({error:'SERVICE_UNAVAILABLE'},503);}
}};


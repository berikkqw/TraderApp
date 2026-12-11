import type Database from 'better-sqlite3';
import {spawn,type ChildProcess} from 'node:child_process';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import type {Server} from 'node:http';
import {mobileHttp} from './mobile-http.js';
import {listAccounts,getAccount} from './accounts.js';
import type {ExchangeService} from './exchange-service.js';
import type {PaperBot} from './paper-bot.js';
import type {MobileBridgeStatus,MobileAccounts} from '../shared/mobileBridge.js';
import {cycle,initialCloud,type CloudState} from '../src/mobile/cloudEngine.js';

export class MobileBridge {
 private state:MobileBridgeStatus={phase:'off',pairing:null,error:null};
 private server:Server|null=null;private tunnel:ChildProcess|null=null;
 private timer:ReturnType<typeof setInterval>|null=null;private busy=false;private generation=0;
 private scans:CloudState=initialCloud();
 constructor(private options:{db:Database.Database;exchanges:ExchangeService;bot:PaperBot;binary:string;allowed():boolean}){}
 status(){return {...this.state};}
 snapshot(){const s=this.scans;return {paper:this.options.bot.snapshot(),scans:s.scans,signals:s.signals,updated:s.updated,attempt:s.attempt,error:s.error,background:'desktop_interval'};}
 accounts():MobileAccounts {
  const {db,exchanges}=this.options;
  const manual=listAccounts(db).accounts.map(a=>({id:a.id,name:a.name,provider:a.broker||'Manual',type:a.isProp?'PROP · '+a.type:a.type,
   balances:[{asset:a.currency,balance:a.currentBalanceMinor/100,equity:a.brokerEquityMinor===null?null:a.brokerEquityMinor/100,category:'account'}],
   positions:getAccount(db,{id:a.id}).positions.map(p=>({symbol:p.symbol,side:p.type===0?'buy':'sell',quantity:String(p.volume),entry:String(p.price_open),pnl:String(p.profit),asset:a.currency})),
   updated:a.lastSyncedAt??a.updatedAt,error:a.syncError}));
  const exchange=exchanges.list().map(a=>({id:a.id,name:a.name,provider:a.provider,type:a.categories.join(' · '),
   balances:[...a.balances.map(b=>({...b,category:'Spot'})),...(a.futures?.balances??[]).map(b=>({...b,category:'USD-M'}))].filter(b=>Number(b.walletBalance)!==0||Number(b.equity??0)!==0).map(b=>({asset:b.asset,balance:Number(b.walletBalance),equity:b.equity===null?null:Number(b.equity),category:b.category})),
   positions:(a.positions??[]).map(p=>({symbol:p.symbol,side:p.side,quantity:p.quantity,entry:p.entryPrice,pnl:p.unrealizedPnl,asset:p.pnlAsset})),
   updated:a.lastSyncedAt,error:a.syncError??a.futuresError??null}));
  return {accounts:[...manual,...exchange],at:new Date().toISOString()};
 }
 async start(){
  if(this.state.phase==='ready'||this.state.phase==='starting')return this.status();
  this.stop();const generation=++this.generation;this.state={phase:'starting',pairing:null,error:null};
  try{
   if(createHash('sha256').update(readFileSync(this.options.binary)).digest('hex')!=='555b46c85582461d189cac30d14ad05480d612613801be9f110b8ce08c5b2113')throw new Error('TUNNEL_MISSING');
   const token=randomBytes(32).toString('base64url');
   this.server=mobileHttp({token,allowed:()=>this.state.phase==='ready'&&this.options.allowed(),status:()=>this.snapshot(),accounts:()=>this.accounts(),control:enabled=>{this.options.bot.control(enabled);return this.snapshot();}});
   await new Promise<void>((resolve,reject)=>{this.server!.once('error',reject);this.server!.listen(0,'127.0.0.1',resolve);});
   if(generation!==this.generation)return this.status();
   const address=this.server.address();if(!address||typeof address==='string')throw new Error('LISTEN_FAILED');
   const tunnel=spawn(this.options.binary,['tunnel','--no-autoupdate','--protocol','http2','--url',`http://127.0.0.1:${address.port}`],{windowsHide:true,stdio:['ignore','pipe','pipe']});this.tunnel=tunnel;
   let buffer='',foundUrl='';let registered=false;let resolveUrl:(url:string)=>void=()=>{};let rejectUrl:(error:Error)=>void=()=>{};
   const ready=new Promise<string>((resolve,reject)=>{resolveUrl=resolve;rejectUrl=reject;});
   const timeout=setTimeout(()=>rejectUrl(new Error('TUNNEL_TIMEOUT')),60000);
   const output=(chunk:Buffer)=>{buffer=(buffer+chunk.toString()).slice(-16000);const match=buffer.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)*\.trycloudflare\.com\b/);if(match)foundUrl=match[0];if(buffer.includes('Registered tunnel connection'))registered=true;if(foundUrl&&registered)resolveUrl(foundUrl);};
   tunnel.stdout?.on('data',output);tunnel.stderr?.on('data',output);
   tunnel.once('error',()=>rejectUrl(new Error('TUNNEL_MISSING')));
   tunnel.once('exit',()=>{rejectUrl(new Error('TUNNEL_STOPPED'));if(generation===this.generation){this.stop();this.state={phase:'error',pairing:null,error:'TUNNEL_STOPPED'};}});
   let url:string;try{url=await ready;}finally{clearTimeout(timeout);}
   if(generation!==this.generation)return this.status();
   this.state={phase:'ready',pairing:'TM1.'+Buffer.from(JSON.stringify({version:1,url,token})).toString('base64url'),error:null};
   this.timer=setInterval(()=>void this.tick(),30000);this.timer.unref();void this.tick();
  }catch(error){if(generation===this.generation){this.stop();this.state={phase:'error',pairing:null,error:error instanceof Error&&['TUNNEL_TIMEOUT','TUNNEL_MISSING','TUNNEL_STOPPED'].includes(error.message)?error.message:'CONNECTION_FAILED'};}}
  return this.status();
 }
 async tick(){
  if(this.busy||this.state.phase!=='ready'||!this.options.allowed())return;
  this.busy=true;const generation=this.generation;
  try{
   // Scanner never owns a second bot. Phone controls the existing desktop demo bot.
   this.scans.paper.enabled=false;this.scans.paper.position=null;
   const next=await cycle(this.scans,async path=>{const r=await fetch('https://fapi.binance.com'+path,{signal:AbortSignal.timeout(8000),redirect:'error'});if(!r.ok)throw new Error(`USD_M_HTTP_${r.status}`);return r.json();},Math.floor(Date.now()/1000));
   if(generation===this.generation)this.scans=next;
  }finally{this.busy=false;}
 }
 stop(){++this.generation;if(this.timer)clearInterval(this.timer);this.timer=null;this.tunnel?.kill();this.tunnel=null;this.server?.closeAllConnections();this.server?.close();this.server=null;this.state={phase:'off',pairing:null,error:null};return this.status();}
}

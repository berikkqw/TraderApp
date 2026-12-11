import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type Database from 'better-sqlite3';
import { openDatabase } from './db.js';
import { TelegramService, telegramSignalText } from './telegram.js';
import { saveSignalEvents } from './signal-archive.js';
import type { SignalArchiveInput } from '../shared/signalArchive.js';
import { priceText } from '../shared/priceText.js';
import { H1_M5_STRATEGY_ID } from '../shared/strategyPresets.js';

const token='123456789:abcdefghijklmnopqrstuvwxyz_123456789';
const cipher={available:()=>true,encrypt:(s:string)=>Buffer.from(`sealed:${s}`),decrypt:(b:Buffer)=>b.toString().slice(7)};
let db:Database.Database,service:TelegramService,now:number,requests:{method:string;body:Record<string,unknown>}[];
let sendResult:()=>Promise<Response>;
let member:Record<string,unknown>,channel:Record<string,unknown>;
const fetcher=vi.fn(async(input:Parameters<typeof fetch>[0],init?:RequestInit)=>{
  const url=new URL(String(input));expect(url.origin).toBe('https://api.telegram.org');expect(init?.redirect).toBe('error');expect(init?.method).toBe('POST');
  const method=url.pathname.split('/').at(-1)!;requests.push({method,body:JSON.parse(String(init?.body))});
  if(method==='sendMessage')return sendResult();
  const result=method==='getMe'?{id:123456789,is_bot:true,username:'test_trader_bot'}:method==='getChat'?channel:member;
  return new Response(JSON.stringify({ok:true,result}));
});
const configure=()=>service.configure({token,chat:'@test_channel',enabled:true,language:'kk'});
function input(id='entry-1'):SignalArchiveInput {
  const time=Math.floor(now/1000);
  return {provider:'binance',symbol:'BTCUSDT',timeframe:'M15',confirmation:'M1',events:[{id,strategyId:'ict',analyzerId:'ict',stage:'entry',time,
    zone:{id:'zone',low:100,high:105,direction:'buy',knownAt:time-300},touchedAt:time-240,sweptAt:time-180,completedAt:time-60,
    entry:110,stopLoss:94,takeProfit:142,liquidity:95,structure:108}]};
}
const sent=()=>requests.filter(r=>r.method==='sendMessage');
async function settle(){await vi.waitFor(()=>expect(db.prepare("SELECT count(*) AS n FROM telegram_deliveries WHERE state='sending'").get()).toEqual({n:0}));}
beforeEach(()=>{
  db=openDatabase(':memory:');now=Date.parse('2026-10-24T10:00:00Z');requests=[];
  channel={id:-1001234567890,type:'channel',title:'Test Channel'};member={status:'administrator',can_post_messages:true};
  sendResult=async()=>new Response(JSON.stringify({ok:true,result:{message_id:42}}));
  service=new TelegramService(db,cipher,fetcher as typeof fetch,()=>now);
});
afterEach(()=>{service.dispose();db.close();vi.clearAllMocks();});
describe('Telegram confirmed-entry delivery',()=>{
  it('identifies the H1/M5 strategy without confusing it with the M15/M1 setup',()=>{
    const batch=input();batch.timeframe='H1';batch.confirmation='M5';batch.events[0].strategyId=H1_M5_STRATEGY_ID;
    const body=telegramSignalText(batch,batch.events[0],'kk');
    expect(body).toContain('ICT + SMC');expect(body).toContain('H1 → M5');expect(body).not.toContain('M15 → M1');
  });
  it('posts identical ICT + SMC evidence once and deduplicates a late counterpart after restart',async()=>{
    await configure();const batch=input(),e=batch.events[0];
    batch.events.push({...e,id:'smc-entry',strategyId:'smc',analyzerId:'smc',zone:{...e.zone!,id:'smc-zone'}});
    saveSignalEvents(db,batch,now,b=>service.signals(b));await settle();
    expect(sent()).toHaveLength(1);expect(sent()[0].body.text).toContain('ICT + SMC');
    service.dispose();service=new TelegramService(db,cipher,fetcher as typeof fetch,()=>now);
    service.signals({...batch,events:[batch.events[1]]});await service.flush();expect(sent()).toHaveLength(1);
    db.prepare("INSERT INTO signal_validity(signal_id,status) SELECT id,'expired' FROM signal_archive").run();
    await service.flush();expect(requests.filter(r=>r.method==='editMessageText')).toHaveLength(1);
  });
  it('does not combine different levels or ICT 2 with ICT 1',async()=>{
    await configure();const batch=input(),e=batch.events[0];
    batch.events.push({...e,id:'different-smc',strategyId:'smc',analyzerId:'smc',stopLoss:93,takeProfit:144},
      {...e,id:'ict2-entry',strategyId:'ict2',analyzerId:'ict2'});
    service.signals(batch);await settle();await service.flush();await service.flush();expect(sent()).toHaveLength(3);
  });
  it('blocks new alerts and cancels a rate-limited queue when account protection trips',async()=>{
    await configure();let allowed=false;service.setProtection(()=>allowed);service.signals(input());await service.flush();expect(sent()).toHaveLength(0);
    allowed=true;sendResult=async()=>new Response(JSON.stringify({ok:false,error_code:429,parameters:{retry_after:1}}),{status:429});service.signals(input());await settle();
    allowed=false;now+=2000;await service.flush();expect(db.prepare('SELECT state FROM telegram_deliveries').get()).toEqual({state:'cancelled'});expect(sent()).toHaveLength(1);
  });
  it('edits only its original delivered post when validity changes, including during a protection pause',async()=>{
    await configure();const batch=input();saveSignalEvents(db,batch,now,b=>service.signals(b));await settle();
    db.prepare("INSERT INTO signal_validity(signal_id,status) SELECT id,'invalid' FROM signal_archive").run();service.setProtection(()=>false);await service.flush();
    const edits=requests.filter(r=>r.method==='editMessageText');expect(edits).toHaveLength(1);expect(edits[0].body).toMatchObject({chat_id:'-1001234567890',message_id:42});expect(String(edits[0].body.text)).toContain('Жарамсыз');expect(sent()).toHaveLength(1);
    await service.flush();expect(requests.filter(r=>r.method==='editMessageText')).toHaveLength(1);
  });
  it('never edits a previous channel after changing destination',async()=>{
    await configure();saveSignalEvents(db,input(),now,b=>service.signals(b));await settle();db.prepare("INSERT INTO signal_validity(signal_id,status) SELECT id,'expired' FROM signal_archive").run();
    channel.id=-1001234567891;await service.configure({chat:'@another_channel',enabled:true,language:'en'});await service.flush();expect(requests.filter(r=>r.method==='editMessageText')).toHaveLength(0);
  });
  it('verifies channel posting rights without publishing, stores encrypted token, never returns it',async()=>{
    const s=await configure();expect(s.enabled).toBe(true);expect(s.botUsername).toBe('test_trader_bot');
    expect(requests.map(r=>r.method)).toEqual(['getMe','getChat','getChatMember']);
    expect(JSON.stringify(s)).not.toContain(token);
    expect(db.prepare('SELECT encrypted_token FROM telegram_config').get()).toEqual({encrypted_token:cipher.encrypt(token)});
  });
  it('rejects group chats and missing posting rights',async()=>{
    channel.type='supergroup';await expect(configure()).rejects.toThrow('CHANNEL');
    channel.type='channel';member.can_post_messages=false;await expect(configure()).rejects.toThrow('PERMISSION');
    expect(service.status().hasToken).toBe(false);expect(sent()).toHaveLength(0);
  });
  it('rejects URLs, malformed tokens and unavailable encryption before network calls',async()=>{
    await expect(service.configure({token,chat:'https://evil.test',enabled:true,language:'kk'})).rejects.toThrow('VALIDATION_ERROR');
    await expect(service.configure({token:'bad/token',chat:'@test_channel',enabled:true,language:'kk'})).rejects.toThrow('VALIDATION_ERROR');
    service.dispose();service=new TelegramService(db,{...cipher,available:()=>false},fetcher as typeof fetch,()=>now);
    await expect(configure()).rejects.toThrow('ENCRYPTION_UNAVAILABLE');expect(requests).toHaveLength(0);
  });
  it('sends only fresh ordered 3/3 events, never intermediate, stale, future or forged completion',async()=>{
    await configure();const batch=input();const e=batch.events[0];
    service.signals({...batch,events:[{...e,id:'zone',stage:'zone'},{...e,id:'sweep',stage:'sweep'},{...e,id:'invalid',sweptAt:undefined},{...e,id:'stale',time:e.time-400},{...e,id:'future',time:e.time+60}]});
    await service.flush();expect(sent()).toHaveLength(0);
    service.signals(batch);await settle();expect(sent()).toHaveLength(1);
    expect(sent()[0].body.chat_id).toBe('-1001234567890');
    expect(sent()[0].body.text).toContain('BTCUSDT · BUY · 3/3');
    expect(sent()[0].body.text).toContain('TP: 142');expect(sent()[0].body.text).toContain('SL: 94');
  });
  it('archive insertion and persistent delivery dedupe prevent repeats after restart',async()=>{
    await configure();const batch=input();
    expect(saveSignalEvents(db,batch,now,b=>service.signals(b))).toBe(1);await settle();
    expect(saveSignalEvents(db,batch,now,b=>service.signals(b))).toBe(0);
    service.dispose();service=new TelegramService(db,cipher,fetcher as typeof fetch,()=>now);
    service.signals(batch);await service.flush();expect(sent()).toHaveLength(1);
  });
  it('does not backfill disabled/archive signals, and pauses pending deliveries',async()=>{
    const old=input('disabled');service.signals(old);await configure();await service.flush();expect(sent()).toHaveLength(0);
    service.disable();service.signals(input());await service.flush();expect(sent()).toHaveLength(0);
    service.disable(true);expect(service.status().hasToken).toBe(false);
  });
  it('honors Telegram retry_after across the entire queue, then sends only still-fresh entries',async()=>{
    await configure();sendResult=async()=>new Response(JSON.stringify({ok:false,error_code:429,parameters:{retry_after:30}}),{status:429});
    service.signals(input());await settle();const next=input('entry-2');next.events[0].stopLoss=93;next.events[0].takeProfit=144;service.signals(next);await service.flush();expect(sent()).toHaveLength(1);
    now+=31_000;sendResult=async()=>new Response(JSON.stringify({ok:true,result:{message_id:43}}));
    await service.flush();await service.flush();expect(sent()).toHaveLength(3);
    expect(service.status().lastError).toBe(null);
  });
  it('expires queued rate-limited entries instead of posting late signals',async()=>{
    await configure();sendResult=async()=>new Response(JSON.stringify({ok:false,error_code:429,parameters:{retry_after:300}}),{status:429});
    service.signals(input());await settle();now+=301_000;await service.flush();expect(sent()).toHaveLength(1);
    expect(db.prepare('SELECT state FROM telegram_deliveries').get()).toEqual({state:'expired'});
  });
  it('does not auto-resend uncertain network outcomes or interrupted sends',async()=>{
    await configure();sendResult=async()=>{throw new Error(`private ${token}`);};
    service.signals(input());await settle();expect(service.status().lastError).toBe('UNKNOWN_DELIVERY');
    await service.flush();service.dispose();db.prepare("UPDATE telegram_deliveries SET state='sending'").run();
    service=new TelegramService(db,cipher,fetcher as typeof fetch,()=>now);await service.flush();
    expect(sent()).toHaveLength(1);expect(service.status().uncertain).toBe(1);expect(JSON.stringify(service.status())).not.toContain(token);
  });
  it('stops sending on revoked permissions and keeps raw upstream descriptions private',async()=>{
    await configure();sendResult=async()=>new Response(JSON.stringify({ok:false,error_code:403,description:`secret ${token}`}),{status:403});
    service.signals(input());await settle();expect(service.status().enabled).toBe(false);expect(service.status().lastError).toBe('PERMISSION');
    service.signals(input('next'));await service.flush();expect(sent()).toHaveLength(1);
  });
  it('changing destination cancels queued posts instead of forwarding old signals',async()=>{
    await configure();sendResult=async()=>new Response(JSON.stringify({ok:false,error_code:429,parameters:{retry_after:30}}),{status:429});
    service.signals(input());await settle();channel.id=-1001234567891;
    await service.configure({chat:'@new_channel',enabled:true,language:'en'});now+=31_000;await service.flush();
    expect(sent()).toHaveLength(1);expect(db.prepare('SELECT state FROM telegram_deliveries').get()).toEqual({state:'cancelled'});
  });
  it('formats price-only text without rounding tiny crypto prices',()=>{
    expect(priceText(0.00000012)).toBe('0.00000012');expect(priceText(1e21)).toBe('1000000000000000000000');expect(priceText(81348.1)).toBe('81348.1');
    const batch=input();expect(telegramSignalText(batch,batch.events[0],'en')).toContain('Entry: 110');
  });
});

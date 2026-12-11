import { signalModelLabel } from '../shared/strategyPresets.js';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { object, seal, text, unseal, type CredentialCipher } from './broker-security.js';
import { boundedJson } from './assistant-audio.js';
import { isConfirmedEntry } from '../src/domain/confirmedEntry.js';
import { timeframeSeconds } from '../shared/charts.js';
import type { SignalArchiveInput } from '../shared/signalArchive.js';
import { telegramErrors, type TelegramError, type TelegramLanguage, type TelegramStatus } from '../shared/telegram.js';
import { priceText } from '../shared/priceText.js';

type Config = { encrypted_token:Buffer|null; enabled:number; chat:string; chat_id:string; bot_id:string;
  bot_username:string; channel_title:string; language:TelegramLanguage; generation:number; last_sent_at:number|null; last_error:TelegramError|null; blocked_until:number };
type Pending = {id:string;generation:number;body:string;expires_at:number};
class ApiError extends Error { constructor(readonly code:TelegramError, readonly retryAfter=0) { super(code); } }
export function telegramError(error:unknown): TelegramError {
  const code = error instanceof Error ? error.message : '';
  return telegramErrors.includes(code as TelegramError) ? code as TelegramError : 'FAILED';
}
export function telegramSignalText(input:SignalArchiveInput, event:SignalArchiveInput['events'][number], language:TelegramLanguage, models = signalModelLabel(event.strategyId,event.analyzerId)):string {
  const labels = {kk:['Кіру бағасы','Растау: аймақ → ликвидтілік → құрылым','Жабылған шам бойынша кіру бағдары.'],ru:['Вход','Подтверждение: зона → ликвидность → структура','Ориентир входа по закрытой свече.'],en:['Entry','Confirmed: zone → liquidity → structure','Entry reference from a closed candle.']}[language];
  return [`${input.symbol} · ${event.zone!.direction.toUpperCase()} · 3/3`,
    `${models} · ${input.provider === 'binance' ? 'Crypto' : 'Forex'} · ${input.timeframe} → ${input.confirmation}`,
    `${labels[0]}: ${priceText(event.entry!)}`,`TP: ${priceText(event.takeProfit!)}`,`SL: ${priceText(event.stopLoss!)}`,
    labels[1],new Date(event.time*1000).toISOString().replace('T',' ').replace('.000Z',' UTC'),labels[2]].join('\n');
}

/** ICT 1 shares the SMC detector. Identical evidence is one setup, not two
 * independent confirmations. Keep ICT 2 and genuinely different setups apart. */
function deliverySetupKey(event: SignalArchiveInput['events'][number]): string {
  if (!['ict','smc'].includes(event.analyzerId)) return event.id;
  return JSON.stringify(['ict-smc',event.time,event.zone?.direction,event.zone?.low,event.zone?.high,
    event.touchedAt,event.sweptAt,event.completedAt,event.entry,event.stopLoss,event.takeProfit,event.structure,event.liquidity]);
}

/** Main-process only. No inbound commands, user-supplied URLs, or trading actions. */
export class TelegramService {
  private allowed=()=>true;
  setProtection(check:()=>boolean){this.allowed=check;}
  private working=false;
  private disposed=false;
  private timer:ReturnType<typeof setInterval>|null=null;
  private controllers=new Set<AbortController>();
  constructor(private db:Database.Database, private cipher:CredentialCipher, private fetcher:typeof fetch=globalThis.fetch, private now=Date.now) {
    // An interrupted HTTP request may already have posted. Never blindly resend it.
    const recovered=db.prepare("UPDATE telegram_deliveries SET state='uncertain' WHERE state='sending'").run().changes;
    if(recovered) db.prepare("UPDATE telegram_config SET last_error='UNKNOWN_DELIVERY' WHERE id=1").run();
  }
  private config():Config { return this.db.prepare('SELECT * FROM telegram_config WHERE id=1').get() as Config; }
  status():TelegramStatus {
    const c=this.config();
    const counts=this.db.prepare("SELECT sum(state='pending' AND expires_at>=?) AS pending, sum(state='uncertain') AS uncertain FROM telegram_deliveries WHERE generation=?").get(this.now(),c.generation) as {pending:number|null;uncertain:number|null};
    return {enabled:!!c.enabled,hasToken:!!c.encrypted_token,secureStorage:this.cipher.available(),chat:c.chat,channelTitle:c.channel_title,botUsername:c.bot_username,language:c.language,lastSentAt:c.last_sent_at,lastError:c.last_error,pending:counts.pending??0,uncertain:counts.uncertain??0};
  }
  private async api(token:string, method:'getMe'|'getChat'|'getChatMember'|'sendMessage'|'editMessageText', payload:Record<string,unknown>):Promise<Record<string,unknown>> {
    const controller=new AbortController();this.controllers.add(controller);
    const timer=setTimeout(()=>controller.abort(),10_000);
    try {
      const response=await this.fetcher(`https://api.telegram.org/bot${token}/${method}`,{method:'POST',redirect:'error',signal:controller.signal,headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
      // Telegram supplies structured errors (including retry_after) on non-2xx responses.
      // Read them with the same size bound; retain the real HTTP status below.
      const raw=await boundedJson(new Response(response.body),64_000);
      if(!raw||typeof raw!=='object')throw new ApiError('NETWORK');
      const body=raw as {ok?:unknown;result?:unknown;error_code?:unknown;parameters?:{retry_after?:unknown}};
      if(!response.ok||body.ok!==true) {
        const code=body.error_code??response.status;
        if(code===429)throw new ApiError('RATE_LIMITED',Math.min(3600,Math.max(1,Number(body.parameters?.retry_after)||30)));
        throw new ApiError(code===401||code===404?'AUTH':code===403?'PERMISSION':code===400?'CHANNEL':'NETWORK');
      }
      if(!body.result||typeof body.result!=='object')throw new ApiError('NETWORK');
      return body.result as Record<string,unknown>;
    } catch(error) { if(error instanceof ApiError)throw error;throw new ApiError('NETWORK'); }
    finally {clearTimeout(timer);this.controllers.delete(controller);}
  }
  async configure(raw:unknown):Promise<TelegramStatus> {
    if(this.working||this.disposed)throw new Error('BUSY');
    const r=object(raw,['chat','enabled','language'],['token']);
    if(typeof r.enabled!=='boolean'||!['kk','ru','en'].includes(String(r.language)))throw new Error('VALIDATION_ERROR');
    const chat=text(r.chat,100);
    if(!/^(@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{5,17})$/.test(chat))throw new Error('VALIDATION_ERROR');
    const c=this.config();
    const token=r.token===undefined? (c.encrypted_token?unseal(this.cipher,c.encrypted_token):''):text(r.token,200);
    if(!/^\d{5,20}:[A-Za-z0-9_-]{30,100}$/.test(token))throw new Error('VALIDATION_ERROR');
    const encrypted=seal(this.cipher,token);
    this.working=true;
    try {
      const bot=await this.api(token,'getMe',{});
      if(bot.is_bot!==true||!Number.isSafeInteger(bot.id))throw new Error('AUTH');
      const channel=await this.api(token,'getChat',{chat_id:chat});
      if(channel.type!=='channel'||!Number.isSafeInteger(channel.id))throw new Error('CHANNEL');
      const member=await this.api(token,'getChatMember',{chat_id:channel.id,user_id:bot.id});
      if(member.status!=='creator'&&(member.status!=='administrator'||member.can_post_messages!==true))throw new Error('PERMISSION');
      if(this.disposed)throw new Error('BUSY');
      this.db.transaction(()=>{
        // Configuration edits cancel any queued old-destination deliveries.
        this.db.prepare("UPDATE telegram_deliveries SET state='cancelled' WHERE state='pending'").run();
        this.db.prepare(`UPDATE telegram_config SET encrypted_token=?,enabled=?,chat=?,chat_id=?,bot_id=?,bot_username=?,channel_title=?,language=?,generation=generation+1,last_error=NULL,last_sent_at=NULL,blocked_until=0 WHERE id=1`)
          .run(encrypted,Number(r.enabled),chat,String(channel.id),String(bot.id),String(bot.username??'').slice(0,100),String(channel.title??chat).slice(0,200),r.language);
      })();
      return this.status();
    } finally {this.working=false;}
  }
  disable(forget=false):TelegramStatus {
    if(this.working||this.disposed)throw new Error('BUSY');
    this.db.transaction(()=>{
      this.db.prepare("UPDATE telegram_deliveries SET state='cancelled' WHERE state='pending'").run();
      this.db.prepare('UPDATE telegram_config SET enabled=0 WHERE id=1').run();
      if(forget)this.db.prepare("UPDATE telegram_config SET encrypted_token=NULL,chat='',chat_id='',bot_id='',bot_username='',channel_title='',last_error=NULL,last_sent_at=NULL,generation=generation+1 WHERE id=1").run();
    })();
    return this.status();
  }
  /** Receives only newly committed archive events. Enabling never backfills history. */
  signals(input:SignalArchiveInput):void {
    if(this.disposed)return;
    const c=this.config(); if(!c.enabled||!c.encrypted_token)return;
    if(!this.allowed())return;
    const now=this.now(),maxAge=Math.max(120,Math.min(timeframeSeconds[input.confirmation],300))*1000;
    const put=this.db.prepare("INSERT OR IGNORE INTO telegram_deliveries(id,generation,body,expires_at,next_attempt,state,created_at,signal_id) VALUES(?,?,?,?,?,'pending',?,?)");
    this.db.transaction(()=>{
      const groups = new Map<string, SignalArchiveInput['events']>();
      for (const event of input.events) {
        const age=now-event.time*1000;
        if(!isConfirmedEntry(event)||age<0||age>maxAge)continue;
        const key = deliverySetupKey(event);
        groups.set(key,[...(groups.get(key)??[]),event]);
      }
      for(const [key, events] of groups) {
        events.sort((a,b)=>Number(b.analyzerId==='ict')-Number(a.analyzerId==='ict'));
        const event=events[0],models=[...new Set(events.map(e=>signalModelLabel(e.strategyId,e.analyzerId)))].join(' + ');
        const id=createHash('sha256').update(JSON.stringify([c.bot_id,c.chat_id,input.provider,input.symbol,input.timeframe,input.confirmation,key])).digest('hex');
        const signalId=createHash('sha256').update(JSON.stringify([input.provider,input.symbol,input.timeframe,input.confirmation,event.id])).digest('hex');
        put.run(id,c.generation,telegramSignalText(input,event,c.language,models),event.time*1000+maxAge,now,now,signalId);
      }
    })();
    void this.flush();
  }
  async flush():Promise<void> {
    if(this.working||this.disposed)return;
    this.working=true;
    try {
      const c=this.config();if(!c.enabled||!c.encrypted_token||c.blocked_until>this.now())return;
      // Update the original channel message. Status text is not a new trade alert.
      const update=this.db.prepare(`SELECT d.id,d.body,d.message_id,v.status FROM telegram_deliveries d JOIN signal_validity v ON v.signal_id=d.signal_id
        WHERE d.state='sent' AND d.generation=? AND COALESCE(d.validity_sent,'active')!=v.status ORDER BY d.created_at DESC LIMIT 1`).get(c.generation) as {id:string;body:string;message_id:number;status:string}|undefined;
      if(update){
        const labels:Record<string,string>={active:'Белсенді / Активен / Active',late:'Кіру бағасы алыстады / Вход упущен / Entry missed',invalid:'Жарамсыз / Недействителен / Invalid',stale:'Дерек ескірді / Данные устарели / Stale data',expired:'Кіру мерзімі өтті / Время входа истекло / Entry expired',target:'TP бағасына жетті / Цена достигла TP / Price reached TP'};
        try{
          await this.api(unseal(this.cipher,c.encrypted_token),'editMessageText',{chat_id:c.chat_id,message_id:update.message_id,text:`${labels[update.status]??update.status}\n\n${update.body}`,link_preview_options:{is_disabled:true}});
          if(!this.disposed)this.db.prepare('UPDATE telegram_deliveries SET validity_sent=? WHERE id=?').run(update.status,update.id);
        }catch(error){if(this.disposed)return;const code=telegramError(error);
          if(code==='RATE_LIMITED')this.db.prepare('UPDATE telegram_config SET blocked_until=?,last_error=? WHERE id=1').run(this.now()+(error instanceof ApiError?error.retryAfter:30)*1000,code);
          else {this.db.prepare('UPDATE telegram_deliveries SET validity_sent=? WHERE id=?').run(update.status,update.id);this.db.prepare('UPDATE telegram_config SET last_error=? WHERE id=1').run(code==='NETWORK'?'UNKNOWN_DELIVERY':code);}
        }
        return;
      }
      if(!this.allowed()){this.db.prepare("UPDATE telegram_deliveries SET state='cancelled' WHERE state='pending'").run();return;}
      this.db.prepare("UPDATE telegram_deliveries SET state='cancelled' WHERE state='pending' AND signal_id IN (SELECT signal_id FROM signal_validity WHERE status!='active')").run();
      this.db.prepare("UPDATE telegram_deliveries SET state='expired' WHERE state='pending' AND expires_at<?").run(this.now());
      const row=this.db.prepare("SELECT * FROM telegram_deliveries WHERE state='pending' AND generation=? AND next_attempt<=? ORDER BY created_at,id LIMIT 1").get(c.generation,this.now()) as Pending|undefined;
      if(!row)return;
      this.db.prepare("UPDATE telegram_deliveries SET state='sending' WHERE id=?").run(row.id);
      try {
        const result=await this.api(unseal(this.cipher,c.encrypted_token),'sendMessage',{chat_id:c.chat_id,text:row.body,link_preview_options:{is_disabled:true}});
        if(!Number.isSafeInteger(result.message_id))throw new ApiError('NETWORK');
        if(this.disposed)return;
        this.db.prepare("UPDATE telegram_deliveries SET state='sent',message_id=? WHERE id=?").run(Number(result.message_id),row.id);
        this.db.prepare('UPDATE telegram_config SET last_sent_at=?,last_error=NULL WHERE id=1').run(this.now());
      } catch(error) {
        if(this.disposed)return;
        const code=telegramError(error);
        // A network timeout/5xx can follow successful delivery. Do not auto-duplicate.
        const state=code==='RATE_LIMITED'?'pending':code==='NETWORK'?'uncertain':'failed';
        const delay=error instanceof ApiError?error.retryAfter*1000:0;
        this.db.prepare('UPDATE telegram_deliveries SET state=?,next_attempt=? WHERE id=?').run(state,this.now()+delay,row.id);
        this.db.prepare('UPDATE telegram_config SET last_error=? WHERE id=1').run(state==='uncertain'?'UNKNOWN_DELIVERY':code);
        if(code==='RATE_LIMITED')this.db.prepare('UPDATE telegram_config SET blocked_until=? WHERE id=1').run(this.now()+delay);
        if(code==='AUTH'||code==='PERMISSION'||code==='CHANNEL')this.db.prepare('UPDATE telegram_config SET enabled=0 WHERE id=1').run();
      }
    } catch { if(!this.disposed)this.db.prepare("UPDATE telegram_config SET last_error='FAILED' WHERE id=1").run(); }
    finally {this.working=false;}
  }
  start():void { if(!this.timer&&!this.disposed){this.timer=setInterval(()=>void this.flush(),1500);void this.flush();} }
  dispose():void { this.disposed=true;if(this.timer)clearInterval(this.timer);this.timer=null;for(const c of this.controllers)c.abort(); }
}

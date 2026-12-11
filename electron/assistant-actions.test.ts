import type Database from 'better-sqlite3';
import {beforeEach,afterEach,describe,it,expect,vi} from 'vitest';
import {openDatabase,runMigrations} from './db.js';
import {migrations} from './migrations/index.js';
import {AssistantActions,parseAction,extractAction,commandDecision,parseLocalReply,requestsNavigation} from './assistant-actions.js';
import {AssistantService} from './assistant.js';
import {createAccount} from './accounts.js';
import {saveDailyPlan} from './trade-plans.js';
import {getCalendarMonth,getCalendarDay} from './calendar.js';
let db:Database.Database,actions:AssistantActions,now:number;
const note={type:'calendar_note',date:'2026-11-18',text:'EURUSD жоспарын қарау'};
beforeEach(()=>{now=Date.parse('2026-10-21T10:00:00Z');db=openDatabase(':memory:');actions=new AssistantActions(db,()=>now);});
afterEach(()=>db.close());
describe('constrained local replies',()=>{
  const payload=(value:unknown)=>({done:true,message:{role:'assistant',content:JSON.stringify(value)}});
  it('accepts educational replies and validated proposals without writing them',()=>{
    expect(parseLocalReply(payload({reply:'One R is initial planned risk.',action:null}))).toEqual({reply:'One R is initial planned risk.',action:null});
    expect(parseLocalReply(payload({reply:'',action:note})).action).toEqual(note);
    expect(actions.notes('2026-11-18')).toEqual([]);
  });
  it.each([{reply:'',action:null},{reply:'x',action:{type:'execute',text:'delete'}},{reply:'x',action:{...note,date:'2026-99-99'}},{reply:'x'},{reply:'x',action:null,extra:'ignored?'}])('rejects malformed content or unauthorized actions %j',value=>{
    expect(()=>parseLocalReply(payload(value))).toThrow('INVALID_RESPONSE');
  });
  it('rejects truncated or oversized model output without creating a draft',()=>{
    expect(()=>parseLocalReply({done:true,message:{role:'assistant',content:'{"reply":"unfinished'}})).toThrow('INVALID_RESPONSE');
    expect(()=>parseLocalReply(payload({reply:'x'.repeat(801),action:null}))).toThrow('INVALID_RESPONSE');
    expect(()=>parseLocalReply({...payload({reply:'',action:note}),done_reason:'length'})).toThrow('INVALID_RESPONSE');
    expect(actions.pending()).toBeNull();
  });
  it('rejects removed Ollama configuration before tools or transport',()=>{
    const transport=vi.fn<typeof fetch>();
    const service=new AssistantService(db,{available:()=>false,encrypt:()=>Buffer.from(''),decrypt:()=>''},{snapshot:async()=>({quotes:[],fetchedAt:new Date(now).toISOString()})},transport,()=>now);
    expect(()=>service.configure({provider:'ollama',model:'qwen3:4b',dailyBriefing:false,dailyHour:9})).toThrow('INVALID_REQUEST');
    expect(transport).not.toHaveBeenCalled();
    expect(actions.pending()).toBeNull();service.dispose();
  });
});
describe('validated app actions',()=>{
  it('distinguishes navigation from asking to write a plan', () => {
    for (const text of ['Open analysis', 'Открой календарь', 'Күнтізбені аш']) expect(requestsNavigation(text)).toBe(true);
    for (const text of ['Маған ертеңге план құрастырып бер.', 'Запиши план на завтра', 'Do not open calendar', 'What is R?']) expect(requestsNavigation(text)).toBe(false);
  });
  it('upgrades without changing saved notes or accounts; repeat migrations are safe',()=>{
    db.close();db=openDatabase(':memory:',migrations.slice(0,18));createAccount(db,{name:'Keep',broker:'Manual',type:'demo',currency:'USD',startingBalanceMinor:100});runMigrations(db);runMigrations(db);
    expect(db.prepare('SELECT count(*) AS n FROM accounts').get()).toEqual({n:1});expect(db.pragma('foreign_key_check')).toEqual([]);
  });
  it('previews without writing, confirms exactly once and appears in calendar',()=>{
    expect(actions.propose(note,'kk')).toContain('2026-11-18');expect(actions.notes(note.date)).toEqual([]);
    const draft=actions.pending()!;expect(actions.decide(draft.id,true)).toEqual({page:'calendar',date:note.date});actions.decide(draft.id,true);
    expect(actions.notes(note.date)).toHaveLength(1);expect(actions.pending()).toBeNull();
    expect(getCalendarMonth(db,{month:'2026-11',accountId:null}).days.find(d=>d.date===note.date)?.noteCount).toBe(1);
    expect(getCalendarDay(db,{date:note.date,accountId:null}).events).toEqual([]); // Personal notes never impersonate economic news.
  });
  it('cancels old drafts when replaced, never saves cancelled drafts',()=>{
    actions.propose(note,'ru');const old=actions.pending()!.id;actions.propose({...note,text:'New'},'ru');actions.decide(old,true);expect(actions.notes(note.date)).toEqual([]);
    actions.decide(actions.pending()!.id,false);expect(actions.pending()).toBeNull();
  });
  it('expires confirmation after 30 minutes',()=>{
    actions.propose(note,'en');now+=31*60000;expect(()=>actions.decide(actions.pending()!.id,true)).toThrow('DRAFT_EXPIRED');expect(actions.notes(note.date)).toEqual([]);
  });
  it.each([{...note,date:'2026-02-30'},{...note,text:''},{...note,type:'order_send'},{type:'navigate',page:'javascript:run'},{...note,type:'daily_plan',accountId:'a',maxTrades:-1,maxLoss:20}])('rejects invalid/unsupported commands %j',raw=>expect(()=>parseAction(raw)).toThrow('INVALID_REQUEST'));
  it('requires explicit limits for a new plan; appends to an existing plan preserving content and limits',()=>{
    const account=createAccount(db,{name:'Demo',broker:'Manual',type:'demo',currency:'USD',startingBalanceMinor:100000}).account.id;
    const action={...note,type:'daily_plan',accountId:account,maxTrades:null,maxLoss:null};actions.propose(action,'en');expect(actions.pending()).toBeNull();
    const plan=saveDailyPlan(db,{accountId:account,date:note.date,biases:[],maxTrades:3,maxLossMinor:2500,strategyIds:[],news:[],notes:'Original'});
    actions.propose({...action,maxTrades:100,maxLoss:9999},'en');actions.decide(actions.pending()!.id,true);
    const saved=db.prepare('SELECT structured_json FROM daily_plans WHERE id=?').get(plan.id) as {structured_json:string};
    expect(JSON.parse(saved.structured_json)).toMatchObject({maxTrades:3,maxLossMinor:2500,notes:'Original\n'+note.text});
  });
  it('creates new plans only with stated limits and rejects changed revisions',()=>{
    const account=createAccount(db,{name:'Demo',broker:'Manual',type:'demo',currency:'USD',startingBalanceMinor:100000}).account.id;
    const action={...note,type:'daily_plan',accountId:account,maxTrades:2,maxLoss:12.34};actions.propose(action,'en');actions.decide(actions.pending()!.id,true);
    const row=db.prepare('SELECT structured_json FROM daily_plans').get() as {structured_json:string};expect(JSON.parse(row.structured_json).maxLossMinor).toBe(1234);
    actions.propose(action,'en');saveDailyPlan(db,{...JSON.parse(row.structured_json),notes:'User edit'});
    expect(()=>actions.decide(actions.pending()!.id,true)).toThrow('DRAFT_CONFLICT');expect((db.prepare('SELECT content FROM daily_plans').get() as {content:string}).content).toBe('User edit');
  });
  it.each(['сақта','Сохрани!','Save.','confirm'])('recognizes explicit confirmation %s',text=>expect(commandDecision(text)).toBe('confirm'));
  it.each(['do not save','не сохраняй','сақтама','сақта ма?'])('never confirms a substring %s',text=>expect(commandDecision(text)).toBeNull());
  it('parses both provider tool formats; rejects unknown or multiple tools',()=>{
    expect(extractAction({status:'completed',output:[{type:'function_call',name:'propose_app_action',arguments:JSON.stringify(note)}]},'openai')).toEqual(note);
    expect(extractAction({done:true,message:{tool_calls:[{function:{name:'propose_app_action',arguments:note}}]}},'ollama')).toEqual(note);
    expect(()=>extractAction({done:true,message:{tool_calls:[{function:{name:'exec',arguments:note}}]}},'ollama')).toThrow();
    expect(()=>extractAction({done:true,message:{tool_calls:[{},{}]}},'ollama')).toThrow();
  });
  it('AI tool call creates a preview, spoken confirmation commits without a second paid request',async()=>{
    const transport=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify({status:'completed',output:[{type:'function_call',name:'propose_app_action',arguments:JSON.stringify(note)}]})));
    const service=new AssistantService(db,{available:()=>true,encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()},{snapshot:async()=>({fetchedAt:new Date(now).toISOString(),quotes:[]})},transport,()=>now);
    service.configure({provider:'openai',model:'mock',apiKey:'fake',dailyBriefing:false,dailyHour:9});
    const state=await service.ask({kind:'chat',text:'18 қараша күнтізбеге EURUSD жоспарын қарау деп жаз',language:'kk',watches:[]});
    expect(state.pending?.action).toEqual(note);expect(actions.notes(note.date)).toHaveLength(0);
    const saved=await service.ask({kind:'chat',text:'сақта',language:'kk',watches:[]});expect(saved.pending).toBeNull();expect(actions.notes(note.date)).toHaveLength(1);expect(transport).toHaveBeenCalledTimes(1);service.dispose();
  });
  it('opens allowlisted pages immediately but automatic briefings have no action tools',async()=>{
    let navigation=true;
    const transport=vi.fn<typeof fetch>(async()=>new Response(JSON.stringify(navigation?{status:'completed',output:[{type:'function_call',name:'propose_app_action',arguments:JSON.stringify({type:'navigate',page:'analysis'})}]}:{status:'completed',output:[{type:'message',role:'assistant',content:[{type:'output_text',text:'Briefing'}]}]})));
    const service=new AssistantService(db,{available:()=>true,encrypt:s=>Buffer.from(s),decrypt:b=>b.toString()},{snapshot:async()=>({fetchedAt:new Date(now).toISOString(),quotes:[]})},transport,()=>now);
    service.configure({provider:'openai',model:'mock',apiKey:'fake',dailyBriefing:true,dailyHour:0});
    expect((await service.ask({kind:'chat',text:'Open analysis',language:'en',watches:[]})).actionReceipt?.page).toBe('analysis');expect(actions.pending()).toBeNull();
    const previousReceipt=service.state().actionReceipt?.id;
    const refused=await service.ask({kind:'chat',text:'Маған ертеңге план құрастырып бер.',language:'kk',watches:[]});
    expect(refused.actionReceipt?.id).toBe(previousReceipt);expect(refused.messages.at(-1)?.content).toContain('шот');
    navigation=false;await service.ask({kind:'daily',text:'',language:'en',watches:[]});expect(JSON.parse(String(transport.mock.calls[2][1]?.body)).tools).toBeUndefined();service.dispose();
  });
});

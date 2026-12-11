// Opt-in integration check using installed local models; no personal data or external AI API.
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { LocalAI } from '../dist-electron/electron/local-ai.js';
import { AssistantService } from '../dist-electron/electron/assistant.js';
import { openDatabase } from '../dist-electron/electron/db.js';
import { defaultPersonalization } from '../dist-electron/shared/assistantPersonalization.js';
import { createAccount } from '../dist-electron/electron/accounts.js';
const root=path.join(process.env.APPDATA,'TraderApp','local-ai');
const local=new LocalAI(root),db=openDatabase(':memory:');
let calls=0;
const service=new AssistantService(db,{available:()=>false,encrypt:()=>{throw Error('Unexpected key');},decrypt:()=>{throw Error('Unexpected key');}},
  {snapshot:async()=>({fetchedAt:new Date().toISOString(),quotes:[]})},async(input,options)=>{
    assert.equal(String(input),'http://127.0.0.1:11434/api/chat');calls++;
    const response=await fetch(input,options);
    if(process.argv.includes('--debug')){
      const data=await response.clone().json();
      console.log('Isolated model diagnostic:',JSON.stringify({message:data.message,done:data.done,done_reason:data.done_reason,prompt_eval_count:data.prompt_eval_count,eval_count:data.eval_count}));
    }
    return response;
  },Date.now,local);
try {
  service.personalize({...defaultPersonalization,name:'Kaito',microphoneEnabled:true,recognitionLanguage:'en'});
  const start=Date.now();
  const text=await service.transcribe({audio:new Uint8Array(await readFile('.artifacts/local-voice.webm')),mimeType:'audio/webm'});
  console.log('Local Whisper:',text.text,'('+Math.round((Date.now()-start)/1000)+' s)');
  assert.match(text.text,/calendar/i);assert.equal(calls,0);
  if(process.argv.includes('--voice-only'))console.log('Real local speech test passed without a key or external fetch.');
  else {
    service.configure({provider:'ollama',model:process.argv.includes('--gguf')?'qwen3:4b-local':'qwen3:4b',dailyBriefing:false,dailyHour:9});
    const response=await service.ask({text:'Трейдингте 1R нені білдіреді? Екі қысқа сөйлеммен қазақша түсіндір. Құралдарды қолданба.',language:'kk',kind:'chat',watches:[]});
    assert.ok(response.messages.at(-1)?.content);assert.equal(calls,1);
    console.log('Local Ollama:',response.messages.at(-1).content);
    const action=await service.ask({text:'Add a calendar note on 2026-11-18: Review my trading journal. Use the calendar_note tool action.',language:'en',kind:'chat',watches:[]});
    assert.equal(action.pending?.action.type,'calendar_note');
    assert.equal(service.calendarNotes({date:'2026-11-18'}).length,0);
    service.decide({id:action.pending.id,confirm:true,language:'en'});
    assert.equal(service.calendarNotes({date:'2026-11-18'}).length,1);
    console.log('Local Ollama created a calendar draft; nothing was written before confirmation.');
    createAccount(db,{name:'Test account',broker:'Manual',type:'demo',currency:'USD',startingBalanceMinor:100000});
    const plan=await service.ask({text:'For Test account, create a daily plan for 2026-11-18. Maximum 3 trades, maximum daily loss 20 USD. Notes exactly: Wait for confirmation before entry.',language:'en',kind:'chat',watches:[]});
    assert.equal(plan.pending?.action.type,'daily_plan');
    assert.equal(plan.pending.action.maxTrades,3);assert.equal(plan.pending.action.maxLoss,20);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM daily_plans').get().n,0);
    service.decide({id:plan.pending.id,confirm:true,language:'en'});
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM daily_plans').get().n,1);
    console.log('Local daily-plan draft and confirmation passed on an isolated in-memory account.');
    const kkNote=await service.ask({text:'Күнтізбеге 2026-11-19 күні мына жазбаны қос: EURUSD жоспарын қарау.',language:'kk',kind:'chat',watches:[]});
    assert.equal(kkNote.pending?.action.type,'calendar_note');assert.equal(kkNote.pending.action.date,'2026-11-19');
    assert.match(kkNote.pending.action.text,/EURUSD/);assert.equal(service.calendarNotes({date:'2026-11-19'}).length,0);
    service.decide({id:kkNote.pending.id,confirm:false,language:'kk'});
    console.log('Kazakh calendar command produced a dated draft; cancellation preserved an empty calendar.');
    const explanation=await service.ask({text:'ICT стратегиясында FVG деген не? Баға сол зонаға келгенде бірден кіру керек пе? Қысқаша түсіндір.',language:'kk',kind:'chat',watches:[]});
    assert.equal(explanation.pending,null);
    const answer=explanation.messages.at(-1).content;
    assert.match(answer,/Fair Value Gap/i);assert.doesNotMatch(answer,/фигура-вентиль/i);
    console.log('Grounded strategy explanation:',answer);
  }
}finally{service.dispose();db.close();}

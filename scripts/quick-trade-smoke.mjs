import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';
const root = process.cwd(), userData = await mkdtemp(path.join(os.tmpdir(),'traderapp-quick-'));
const env = {...process.env,TRADERAPP_USER_DATA:userData}; delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
const labels=JSON.parse(await readFile('src/i18n/manualLedger.ru.json','utf8'));
let app; const errors=[];
try {
  app=await electron.launch({args:['.'],cwd:root,env,timeout:30000});
  const page=await app.firstWindow(); page.on('pageerror',e=>errors.push(e.message)); await page.getByRole('heading',{level:1}).waitFor();
  const invoke=(channel,request)=>page.evaluate(({channel,request})=>window.desktop.invoke(channel,request),{channel,request});
  const created=await invoke('prop:create',{account:{name:'Prop 5K test',broker:'FundingPips',type:'demo',currency:'USD',startingBalanceMinor:500000},rules:{company:'FundingPips',phase:'Phase 1',initialCapitalMinor:500000,payoutDays:14,traderSharePercent:80,dailyLossPercent:5,maxLossPercent:10,drawdownMode:'static',dailyBasis:'initial',profitTargetPercent:8,maxRiskPercent:1,minTradingDays:3,utcOffsetMinutes:120,resetHour:0,notes:''}});
  assert.equal(created.ok,true); const id=created.value.details.account.id;
  const second=await invoke('accounts:create',{name:'Separate account',broker:'Manual',type:'demo',currency:'USD',startingBalanceMinor:100000});
  const signal=await invoke('signals:record',{provider:'forex',symbol:'EURUSD',timeframe:'M15',confirmation:'M1',events:[{id:'quick-smoke',stage:'entry',time:Math.floor(Date.now()/1000)-60,strategyId:'strategy:template:ict',analyzerId:'ict',zone:{id:'zone',low:1.099,high:1.1,direction:'buy',knownAt:Math.floor(Date.now()/1000)-300},entry:1.1,stopLoss:1.099,takeProfit:1.102}]});assert.equal(signal.ok,true);
  await page.getByTestId('workspace-section-tabs').getByRole('button',{name:'Открыть сделку',exact:true}).click();
  await page.getByTestId('trade-entry-page').getByLabel('Счёт',{exact:true}).selectOption(id);
  await page.getByRole('button',{name:'Открыть сделку',exact:true}).last().click();
  let form=page.getByTestId('quick-trade-form'); await form.getByLabel('Последние сигналы',{exact:true}).selectOption({index:1});
  await form.getByLabel(labels.exitPrice,{exact:true}).fill('1,102');
  assert.equal(await form.getByLabel(labels.entryPrice,{exact:true}).inputValue(),'1.1');
  assert.equal(await form.getByLabel('Лот · автоматически',{exact:true}).inputValue(),'0.5');
  assert.equal(await form.getByLabel(labels.commission,{exact:true}).count(),0);
  assert.equal(await form.getByLabel(labels.pipSize,{exact:true}).count(),0);
  assert.equal(await form.getByLabel(labels.status,{exact:true}).count(),0);
  await form.getByText('Результат без расходов: 100.00 USD',{exact:true}).waitFor();
  await mkdir('.artifacts/quick-trade',{recursive:true});await page.screenshot({path:'.artifacts/quick-trade/form.png'});
  await form.getByRole('button',{name:'Сохранить',exact:true}).click();await form.waitFor({state:'hidden'});
  const rows=(await invoke('ledger:list',{accountId:id})).value.rows;
  assert.equal(rows.length,1); assert.equal(rows[0].trade.status,'closed'); assert.equal(rows[0].trade.lots,0.5);assert.equal(rows[0].netMinor,10000);assert.ok(rows[0].input.signalId);
  assert.equal((await invoke('accounts:get',{id})).account.currentBalanceMinor,510000);
  assert.equal((await invoke('accounts:get',{id:second.account.id})).account.currentBalanceMinor,100000);
  // Reopening does not recalculate the recorded lot using the new balance.
  await page.getByRole('button',{name:'EURUSD · BUY',exact:true}).click();form=page.getByTestId('quick-trade-form');
  assert.equal(await form.getByLabel('Лот · автоматически',{exact:true}).inputValue(),'0.5');
  await form.getByRole('button',{name:'Отмена',exact:true}).click();
  await page.screenshot({path:'.artifacts/quick-trade/history.png'});
  assert.equal(await page.locator('a[href="https://claude.ai/"]').count(),1);
  await app.evaluate(({shell})=>{globalThis.__openedLinks=[];shell.openExternal=async url=>{globalThis.__openedLinks.push(url);};});
  await page.locator('a[href="https://claude.ai/"]').click();
  await page.waitForTimeout(200);
  assert.deepEqual(await app.evaluate(()=>globalThis.__openedLinks),['https://claude.ai/']);
  assert.equal(await page.evaluate(async()=>{try{await window.desktop.invoke('assistant:local',{action:'status'});return false;}catch{return true;}}),true);
  const disabled=await invoke('assistant:configure',{provider:'ollama',model:'qwen3:4b',dailyBriefing:false,dailyHour:9});assert.equal(disabled.ok,false);
  for (const [lang,title] of [['kk','Мәміле ашу'],['en','Open trade']]) {
    await invoke('settings:set',{key:'language',value:lang});await page.reload();await page.getByRole('heading',{level:1}).waitFor();
    await page.getByTestId('workspace-section-tabs').getByRole('button',{name:title,exact:true}).click();await page.getByTestId('trade-entry-page').waitFor();
  }
  assert.deepEqual(errors,[]);console.log('Quick trade smoke passed: prop lot, 1:100 margin, closed ledger, signal link, separate accounts, preserved lot, RU/KK/EN, Ollama disabled.');
} finally {
  if(app)await app.close();
  assert.equal(path.dirname(userData),os.tmpdir());assert.ok(path.basename(userData).startsWith('traderapp-quick-'));
  await rm(userData,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}

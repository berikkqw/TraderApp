import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';

const root=fileURLToPath(new URL('..',import.meta.url));
const userData=await mkdtemp(path.join(os.tmpdir(),'traderapp-prop-smoke-'));
const env={...process.env,TRADERAPP_USER_DATA:userData};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
const ru=JSON.parse(await readFile(path.join(root,'src/i18n/ru.json'),'utf8'));
const labels=JSON.parse(await readFile(path.join(root,'src/i18n/manualLedger.ru.json'),'utf8'));
const errors=[];let app;
try {
  app=await electron.launch({args:['.'],cwd:root,env,timeout:30000});
  const page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.getByRole('heading',{level:1}).waitFor();
  const invoke=(channel,request)=>page.evaluate(({channel,request})=>window.desktop.invoke(channel,request),{channel,request});
  const signal=await invoke('signals:record',{provider:'forex',symbol:'EURUSD',timeframe:'M15',confirmation:'M1',events:[{
    id:'prop-smoke-entry',stage:'entry',time:Math.floor(Date.now()/1000)-86400,strategyId:'strategy:template:ict',analyzerId:'ict',
    zone:{id:'zone',low:1.09,high:1.1,direction:'buy',knownAt:Math.floor(Date.now()/1000)-90000},entry:1.1,stopLoss:1.09,takeProfit:1.12,
  }]});assert.equal(signal.ok,true);
  await page.getByRole('navigation').getByRole('button',{name:ru.navigation.accounts,exact:true}).click();
  await page.getByTestId('create-prop-account').click();const form=page.getByTestId('account-form');
  await form.locator('#account-name').fill('Prop 5K test');await form.locator('#account-broker').fill('Example firm');
  await form.locator('#account-currency').selectOption('USD');await form.locator('#account-starting-balance').fill('5000');
  await form.getByLabel('Компания',{exact:true}).fill('Example firm');
  const started=new Date(Date.now()-16*86400000).toISOString().slice(0,10);await form.getByLabel('Начало текущего периода выплат',{exact:true}).fill(started);
  await form.getByRole('button',{name:ru.accounts.review,exact:true}).click();
  await page.getByTestId('confirmation-dialog').getByRole('button',{name:ru.accounts.confirmSave,exact:true}).click();
  await page.getByTestId('prop-panel').waitFor();const accounts=await invoke('accounts:list');const id=accounts.accounts[0].id;
  const ledger=page.getByTestId('manual-ledger');await ledger.getByText('Сигналы 3/3 · выберите для записи сделки',{exact:true}).click();
  await ledger.getByRole('button',{name:/3\/3 · EURUSD/}).click();const trade=page.getByTestId('manual-ledger-form');
  assert.equal(await trade.getByLabel(labels.entryPrice,{exact:true}).inputValue(),'1.1');
  await trade.getByLabel(labels.exitPrice,{exact:true}).fill('1.11');await trade.getByLabel(labels.lots,{exact:true}).fill('1');
  await trade.getByRole('button',{name:ru.dailyPlan.saveReview,exact:true}).click();await trade.getByRole('button',{name:ru.dailyPlan.confirm,exact:true}).click();await trade.waitFor({state:'hidden'});
  assert.equal((await invoke('accounts:get',{id})).account.currentBalanceMinor,600000);
  const rows=(await invoke('ledger:list',{accountId:id})).value.rows;assert.ok(rows[0].signal);assert.equal(rows[0].netMinor,100000);
  const panel=page.getByTestId('prop-panel');await panel.getByRole('button',{name:'Записать выплату',exact:true}).click();
  const payout=page.getByRole('dialog');await payout.getByText(/800.*USD.*200.*USD/).waitFor();
  await payout.getByRole('button',{name:ru.accounts.confirmSave,exact:true}).click();await payout.waitFor({state:'hidden'});
  assert.equal((await invoke('accounts:get',{id})).account.currentBalanceMinor,500000);
  const state=(await invoke('prop:get',{accountId:id})).value;assert.equal(state.history.find(c=>c.endedAt).traderMinor,80000);
  await mkdir(path.join(root,'.artifacts'),{recursive:true});await page.screenshot({path:path.join(root,'.artifacts','prop-account.png')});
  await page.getByRole('navigation').getByRole('button',{name:ru.navigation.journal,exact:true}).click();await page.getByTestId('journal-executions').getByText(/3\/3 · ICT/).waitFor();
  await page.getByRole('navigation').getByRole('button',{name:ru.navigation.dashboard,exact:true}).click();await page.getByTestId('all-accounts').getByText('Prop 5K test',{exact:true}).waitFor();
  await page.screenshot({path:path.join(root,'.artifacts','prop-overview.png')});
  assert.deepEqual(errors,[]);console.log('Prop desktop smoke passed: UI create, 3/3 actual execution, net balance, 80/20 payout, journal, all-account overview.');
} finally {
  if(app)await app.close().catch(()=>{});
  if(path.dirname(path.resolve(userData))===path.resolve(os.tmpdir())&&path.basename(userData).startsWith('traderapp-prop-smoke-'))await rm(userData,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
import { openDatabase } from '../dist-electron/electron/db.js';
import { syncBrokerTrades } from '../dist-electron/electron/broker-trades.js';

const root=fileURLToPath(new URL('..',import.meta.url));
const userData=await mkdtemp(path.join(os.tmpdir(),'traderapp-planning-smoke-'));
const artifacts=path.join(root,'.artifacts');
const ru=JSON.parse(await readFile(path.join(root,'src/i18n/ru.json'),'utf8'));
const kk=JSON.parse(await readFile(path.join(root,'src/i18n/kk.json'),'utf8'));
const env={...process.env,TRADERAPP_USER_DATA:userData};delete env.ELECTRON_RUN_AS_NODE;
let app,page;const errors=[];
const imagePath=path.join(userData,'fixture.png');
const invoke=(channel,request)=>page.evaluate(({channel,request})=>window.desktop.invoke(channel,request),{channel,request});
const localDate=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const navigate=async(lang,key)=>page.getByRole('button',{name:lang.navigation[key],exact:true}).click();
const snapshot=async(accountId)=>{const result=await invoke('planning:snapshot',{accountId,date:localDate()});assert.equal(result.ok,true);return result.value;};
async function launch(lang=ru){app=await electron.launch({args:['.'],cwd:root,env});page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.getByRole('heading',{level:1}).waitFor();await navigate(lang,'dailyPlan');}
async function uploadFixture(){await app.evaluate(({dialog},file)=>{dialog.showOpenDialog=async()=>({canceled:false,filePaths:[file]});},imagePath);}
async function createThroughWizard(accountId){
  await page.locator('#daily-account').selectOption(accountId);
  await page.getByTestId('trade-plan-start').click();const wizard=page.getByTestId('trade-plan-wizard');
  await wizard.getByTestId('plan-next').click();await wizard.getByRole('alert').waitFor();
  await wizard.locator('#plan-strategy').selectOption('strategy:template:smc');
  await wizard.locator('[data-testid^="plan-check-"]').first().waitFor();
  for(const check of await wizard.locator('[data-testid^="plan-check-"]').all())await check.check();
  await wizard.getByTestId('plan-next').click();
  await wizard.locator('#plan-setup').fill('Liquidity sweep, structure confirmation and risk recorded before execution.');
  await wizard.getByTestId('plan-next').click();await wizard.getByRole('alert').waitFor();
  await wizard.getByTestId('plan-upload').click();await wizard.locator('img').waitFor();
  await wizard.getByTestId('plan-next').click();
  await wizard.locator('#plan-entry').fill('1.1');await wizard.locator('#plan-sl').fill('1.099');await wizard.locator('#plan-tp').fill('1.102');await wizard.locator('#plan-risk').fill('2');
  await wizard.getByTestId('plan-next').click();assert.equal(await wizard.getByTestId('plan-save').isDisabled(),true);
  await wizard.getByTestId('plan-back').click();await wizard.locator('#plan-risk').fill('1');await wizard.getByTestId('plan-next').click();
  assert.equal(await wizard.getByTestId('plan-save').isEnabled(),true);
  await page.screenshot({path:path.join(artifacts,'planning-wizard-ru.png')});
  await wizard.getByTestId('plan-save').click();await wizard.waitFor({state:'hidden'});
  return (await snapshot(accountId)).trades.find(row=>row.status==='planned');
}
async function action(tradeId,kind){const row=page.locator(`[data-trade-id="${tradeId}"]`);await row.getByTestId(`trade-${kind}`).click();await page.getByTestId('trade-action-confirm').click();await page.getByTestId('trade-action-dialog').waitFor({state:'hidden'});}
try{
  await mkdir(artifacts,{recursive:true});
  await writeFile(imagePath,Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZIcAAAAASUVORK5CYII=','base64'));
  await launch();
  const account=await invoke('accounts:create',{name:'Discipline manual',broker:'',currency:'USD',type:'demo',startingBalanceMinor:1_000_000});
  await navigate(ru,'accounts');await navigate(ru,'dailyPlan');await page.locator('#daily-account').selectOption(account.account.id);
  await page.getByTestId('daily-plan-form').waitFor();await page.locator('#daily-max-trades').fill('3');await page.locator('#daily-max-loss').fill('300');
  await page.locator('#daily-news').fill('Do not enter around high-impact news');await page.locator('#daily-notes').fill('Wait for a clean setup');
  await page.getByTestId('daily-plan-save').click();
  await page.waitForFunction(()=>document.querySelector('summary')?.textContent?.includes('Сохранён') || !document.querySelector('details')?.open);
  await page.screenshot({path:imagePath,clip:{x:0,y:0,width:240,height:120}});
  await uploadFixture();const planned=await createThroughWizard(account.account.id);assert.ok(planned);
  assert.equal((await invoke('accounts:get',{id:account.account.id})).account.currentBalanceMinor,1_000_000);
  assert.equal((await snapshot(account.account.id)).discipline.tradesToday,1);
  await action(planned.id,'start');await page.getByTestId('trade-tab-open').click();
  await page.locator(`[data-trade-id="${planned.id}"]`).getByTestId('trade-close').click();
  const review=page.getByTestId('trade-review-dialog');await review.locator('#review-exit').fill('1.102');
  await page.waitForFunction(()=>document.querySelector('#review-pnl')?.value==='200.00');
  await review.locator('#review-pnl').fill('195.00');await review.locator('#review-emotion-rating').selectOption('4');await review.locator('#review-notes').fill('Followed the plan; commission included.');
  await review.getByTestId('trade-review-save').click();await review.getByTestId('trade-close-confirm').waitFor();await review.getByTestId('trade-review-save').click();await review.waitFor({state:'hidden'});
  assert.equal((await invoke('accounts:get',{id:account.account.id})).account.currentBalanceMinor,1_019_500);
  await page.getByTestId('trade-tab-closed').click();await page.locator(`[data-trade-id="${planned.id}"]`).waitFor();
  await page.screenshot({path:path.join(artifacts,'daily-plan-ru.png')});
  await navigate(ru,'settings');await page.locator('#discipline-planValidityMinutes').fill('90');await page.getByTestId('discipline-settings').getByRole('button',{name:ru.dailyPlan.saveSettings,exact:true}).click();
  await invoke('settings:set',{key:'language',value:'kk'});await page.reload();await page.getByRole('heading',{level:1}).waitFor();await navigate(kk,'dailyPlan');
  await page.getByTestId('daily-plan-page').waitFor();await page.screenshot({path:path.join(artifacts,'daily-plan-kk.png')});
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(900,700));await page.waitForFunction(()=>innerWidth<1000);
  assert.equal(await page.locator('main').evaluate(node=>node.scrollWidth<=node.clientWidth),true);
  assert.equal((await invoke('planning:get-settings',undefined)).value.planValidityMinutes,90);
  await app.close();app=null;

  // Persisted mock broker observation exercises real matching without a terminal or credentials.
  const db=openDatabase(path.join(userData,'traderapp.sqlite'));let brokerId,brokerPlan;
  try{
    const {createAccount}=await import('../dist-electron/electron/accounts.js');
    const {createTradePlan,saveDailyPlan}=await import('../dist-electron/electron/trade-plans.js');
    brokerId=createAccount(db,{name:'XM mock',broker:'XM',type:'demo',currency:'USD',startingBalanceMinor:1_000_000}).account.id;
    db.prepare("UPDATE accounts SET source='mt5',broker_balance_minor=1000000 WHERE id=?").run(brokerId);
    saveDailyPlan(db,{accountId:brokerId,date:localDate(),biases:[],maxTrades:5,maxLossMinor:30000,strategyIds:[],news:[],notes:''});
    const instrumentId=db.prepare("SELECT id FROM instruments WHERE symbol='EURUSD'").get().id;
    const checkedRuleIds=db.prepare("SELECT id FROM strategy_rules WHERE strategy_id='strategy:template:smc'").all().map(row=>row.id);
    brokerPlan=createTradePlan(db,{accountId:brokerId,instrumentId,strategyId:'strategy:template:smc',side:'buy',checkedRuleIds,setup:'Broker linking fixture',screenshotId:planned.screenshotId,entry:1.1,stopLoss:1.099,takeProfit:1.102,riskPercent:1},{validateScreenshot:()=>true});
    const at=Date.now()+1000;
    db.transaction(()=>syncBrokerTrades(db,brokerId,[{ticket:'700',identifier:'700',time:at/1000,time_msc:at,type:0,volume:1.2,price_open:1.1,price_current:1.1005,sl:0,tp:1.102,profit:60,swap:0,symbol:'EURUSDm'}],[],[]))();
  }finally{db.close();}
  await launch(kk);await page.locator('#daily-account').selectOption(brokerId);await page.getByTestId('trade-tab-open').click();
  const brokerRow=page.locator(`[data-trade-id="${brokerPlan.id}"]`);await brokerRow.waitFor();assert.equal(await brokerRow.getByTestId('trade-close').count(),0);
  await action(brokerPlan.id,'unlink');await page.getByTestId('trade-tab-unplanned').click();await page.getByTestId('trade-row').waitFor();
  const actual=(await snapshot(brokerId)).trades.find(row=>row.status==='open');assert.equal(actual.isPlanned,false);
  await page.getByTestId('trade-row').getByTestId('trade-review').click();
  await page.locator('#review-strategy').selectOption('strategy:template:ict');await page.locator('#review-notes').fill('Post-hoc review');await page.getByTestId('trade-review-save').click();await page.getByTestId('trade-review-dialog').waitFor({state:'hidden'});
  const reviewed=(await snapshot(brokerId)).trades.find(row=>row.id===actual.id);assert.equal(reviewed.isPlanned,false);assert.ok(reviewed.rules.every(rule=>rule.postHoc));
  assert.deepEqual(errors,[]);
  console.log('Planning smoke passed: daily plan, mandatory wizard, screenshots, risk gate, manual close/balance, RU/KK, responsive layout, restart, broker link/unlink and post-hoc review.');
}catch(error){
  if(page && !page.isClosed()) { await page.screenshot({path:path.join(artifacts,'planning-smoke-failure.png')}); console.error(await page.locator('[role="alert"]').allTextContents()); }
  throw error;
}finally{
  if(app)await app.close();
  assert.equal(path.dirname(path.resolve(userData)),path.resolve(os.tmpdir()),'Unsafe cleanup');
  assert.ok(path.basename(userData).startsWith('traderapp-planning-smoke-'),'Unsafe cleanup');
  await rm(userData,{recursive:true,force:true});
}

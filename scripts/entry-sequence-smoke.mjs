import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { _electron as electron } from 'playwright';
const root = process.cwd();
const testH1=process.argv.includes('--h1'),confirmationStep=testH1?300:60;
const testTelegram=process.argv.includes('--telegram');
const testProtection=process.argv.includes('--blocked');
const userData = await mkdtemp(path.join(os.tmpdir(), 'traderapp-entry-sequence-'));
const bootstrap = path.join(userData, 'bootstrap.mjs');
await writeFile(bootstrap, `import { installSequenceTransport } from ${JSON.stringify(pathToFileURL(path.join(root, 'scripts/fixtures/sequence-transport.mjs')).href)};\ninstallSequenceTransport({h1:${testH1}});\n${testTelegram?`const {installTelegramTransport}=await import(${JSON.stringify(pathToFileURL(path.join(root,'scripts/fixtures/telegram-transport.mjs')).href)});installTelegramTransport();`:''}\nconst realNow = Date.now; globalThis.__desktopClock = null; Date.now = () => globalThis.__desktopClock ?? realNow();\nawait import(${JSON.stringify(pathToFileURL(path.join(root, 'dist-electron/electron/main.js')).href)});`);
if(testProtection){
 const {readFile}=await import('node:fs/promises');const source=await readFile(bootstrap,'utf8');
 const seed=`const {openDatabase}=await import(${JSON.stringify(pathToFileURL(path.join(root,'dist-electron/electron/db.js')).href)});const {createAccount}=await import(${JSON.stringify(pathToFileURL(path.join(root,'dist-electron/electron/accounts.js')).href)});const db=openDatabase(${JSON.stringify(path.join(userData,'traderapp.sqlite'))});const a=createAccount(db,{name:'Protection test',broker:'Manual',currency:'USD',type:'real',startingBalanceMinor:2000}).account;globalThis.__protectionAccount=a.id;const at=new Date().toISOString();db.prepare("INSERT INTO trades(id,account_id,symbol,side,volume,entry_price,status,pnl_minor,opened_at,closed_at,created_at,updated_at) VALUES('loss',?,'EURUSD','buy',1,1.1,'closed',-50,?,?,?,?)").run(a.id,at,at,at,at);db.close();\n`;
 await writeFile(bootstrap,seed+source);
}
const env = { ...process.env, TRADERAPP_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app;
try {
  app = await electron.launch({ args: [bootstrap], cwd: root, env });
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().forEach(w => w.hide()));
  const page = await app.firstWindow(), errors = [];
  page.setDefaultTimeout(15_000);
  page.on('pageerror', e => errors.push(e.message));
  const desktop = await page.evaluate(() => window.desktop.invoke('desktop:status', undefined));
  assert.equal(desktop.trayAvailable, true, 'Tray icon must be created from the bundled asset');
  await app.evaluate(({ Notification }) => {
    globalThis.__testNotifications = [];
    Object.defineProperty(Notification, 'isSupported', { value: () => true });
    Notification.prototype.show = function () {
      globalThis.__testNotifications.push({title:this.title, body:this.body});
      this.emit('show');
    };
  });
  await page.locator('[data-destination=analysis]').click();
  if(testH1){await page.getByTestId('card-profile').waitFor();await page.getByTestId('card-profile').selectOption('ict-smc-h1');}
  if(testTelegram){
    await page.getByTestId('analysis-tool-telegram').click();
    await page.getByTestId('telegram-token').fill('123456789:abcdefghijklmnopqrstuvwxyz_123456789');
    await page.getByTestId('telegram-chat').fill('@synthetic_channel');
    await page.getByTestId('telegram-enabled').check();
    await page.getByLabel('Telegram language').selectOption('en');
    await page.getByTestId('telegram-save').click();
    await page.getByText('Право публикации в канале проверено. Настройки сохранены.',{exact:true}).waitFor();
    assert.equal(await page.getByTestId('telegram-token').inputValue(),'');
    assert.equal(await app.evaluate(()=>globalThis.__telegramSmoke.posts.length),0,'Connection verification must not publish');
    await page.getByRole('dialog').screenshot({path:path.join(root,'.artifacts','telegram-settings.png')});
    await page.getByRole('dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
  }
  await page.locator('[data-entry-stage="waiting"]').first().waitFor();
  await page.waitForFunction(n => document.querySelectorAll('[data-entry-stage="waiting"]').length >= n,testH1?1:3);
  await page.getByTestId('ict2-hierarchy').waitFor();
  assert.ok(await page.getByTestId('ict2-hierarchy').getByText(/H4 .* H1 .*M15.*M5/).count());
  await page.evaluate(() => {
    window.__soundCount = 0;
    const original = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function () { window.__soundCount++; return original.call(this); };
  });
  await page.getByRole('button', { name: 'Включить или выключить звук сигнала', exact: true }).click();
  await page.waitForFunction(() => window.__soundCount === 4);
  if(!testH1)assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 6);
  const base = await app.evaluate(() => globalThis.__sequenceSmoke.base);
  await page.locator('[data-destination=dashboard]').click();
  const windowId = await app.evaluate(({BrowserWindow}) => {
    const win = BrowserWindow.getAllWindows()[0];
    const id = win.id; win.close(); return id;
  });
  assert.equal(await app.evaluate(({BrowserWindow}, id) => {
    const win = BrowserWindow.fromId(id); return !!win && !win.isDestroyed() && !win.isVisible();
  }, windowId), true, 'Close must retain the hidden renderer and its subscriptions');
  if(!testH1)assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 6);
  await app.evaluate(() => { globalThis.__testNotifications = []; });
  await page.clock.setFixedTime(new Date((base + 61) * 1000));
  await app.evaluate(() => globalThis.__sequenceSmoke.emit(0, false));
  await page.waitForTimeout(200);
  assert.equal(await page.evaluate(() => window.__soundCount), 4, 'Forming candle must not alert');
  for (const [index, stage, sounds] of [[0, 'zone', 4], [1, 'sweep', 4], [2, 'entry', testProtection?4:8]]) {
    if(testProtection&&stage==='entry'){
      const id=await app.evaluate(()=>globalThis.__protectionAccount);const gate=await page.evaluate(id=>window.desktop.invoke('risk:configure',{account:'manual:'+id,enabled:true,limit:.4,feePercent:.05,slippagePercent:.05}),id);assert.ok(gate.ok&&gate.value.blocked);
    }
    await page.clock.setFixedTime(new Date((base + (index + 1) * confirmationStep + 1) * 1000));
    await app.evaluate((_, time) => { globalThis.__desktopClock = time; }, (base + (index + 1) * confirmationStep + 1) * 1000);
    await app.evaluate((_, i) => globalThis.__sequenceSmoke.emit(i), index);
    await page.waitForFunction(s => document.querySelector(`[data-entry-stage="${s}"]`), stage);
    await page.waitForFunction(n => window.__soundCount === n, sounds);
    if (stage === 'entry'&&!testProtection) await page.locator('.signal-toast').waitFor();
    else assert.equal(await page.locator('.signal-toast').count(), 0);
    if(testTelegram){
      if(stage==='entry'&&!testProtection)await page.waitForFunction(async()=>{const r=await window.desktop.invoke('telegram:status',undefined);return r.ok&&r.value.lastSentAt!==null&&r.value.pending===0;});
      const posts=await app.evaluate(()=>globalThis.__telegramSmoke.posts);
      if(stage!=='entry'||testProtection)assert.equal(posts.length,0,'Intermediate or protected entries must never post to Telegram');
      else {assert.ok(posts.length>0);for(const post of posts){assert.equal(post.chat_id,'-1001234567890');assert.ok(post.text.includes('3/3'));assert.ok(post.text.includes('Entry: 110'));assert.ok(post.text.includes('TP: 142'));assert.ok(post.text.includes('SL: 94'));if(testH1)assert.ok(post.text.includes('H1 → M5'));}}
    }
    await app.evaluate((_, i) => globalThis.__sequenceSmoke.emit(i), index);
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(() => window.__soundCount), sounds, 'Duplicate bars must be silent');
    await page.waitForFunction(async count => {
      const date = new Date().toISOString().slice(0, 10);
      const result = await window.desktop.invoke('signals:list', {from:date,to:date,page:1});
      return result.ok && result.value.total >= count;
    }, index + 1);
  }
  const nativeNotices = await app.evaluate(() => globalThis.__testNotifications);
  if(testTelegram){
    // Distinct analyzers can finish in separate archive batches. Drain their
    // legitimate posts before testing a duplicate close against a stable count.
    await page.waitForTimeout(2000);
    await page.waitForFunction(async()=>{const r=await window.desktop.invoke('telegram:status',undefined);return r.ok&&r.value.pending===0;});
    const before=await app.evaluate(()=>globalThis.__telegramSmoke.posts.length);
    const combined=await app.evaluate(()=>globalThis.__telegramSmoke.posts.filter(p=>p.text.includes('ICT + SMC')));
    assert.equal(combined.length,testProtection?0:1,'Equivalent ICT and SMC evidence must be one combined post unless protection blocks delivery');
    await app.evaluate(()=>globalThis.__sequenceSmoke.emit(2));
    await page.waitForTimeout(1700);
    assert.equal(await app.evaluate(()=>globalThis.__telegramSmoke.posts.length),before,'Duplicate closes must not repost to the channel');
  }
  assert.equal(nativeNotices.length, 0, 'Isolated smoke profile must not register native Windows notifications');
  await app.evaluate(({BrowserWindow}) => {
    const win = BrowserWindow.getAllWindows()[0]; win.show();
    win.webContents.send('desktop:event', 'open-analysis');
  });
  await page.getByRole('heading', {name:'Анализ',exact:true,level:1}).waitFor();
  await page.locator('[data-destination=analysis]').click();
  await page.locator('[data-testid="signal-card"]').screenshot({ path: path.join(root, '.artifacts', 'entry-sequence-front.png') });
  await page.getByRole('button', { name: 'Подробности ↻', exact: true }).click();
  await page.locator('.signal-reverse').getByText('Ориентир входа на закрытии 110', { exact: false }).first().waitFor();
  assert.ok(await page.locator('.signal-reverse').getByText('SL 94', { exact: true }).count());
  assert.ok(await page.locator('.signal-reverse').getByText('TP 142', { exact: true }).count());
  // Stub only clipboard storage so the user's real clipboard stays untouched.
  await app.evaluate(({clipboard})=>{globalThis.__copiedPrice='';clipboard.writeText=text=>{globalThis.__copiedPrice=text;};});
  for(const [name,value] of [['entry','110'],['tp','142'],['sl','94']]) {
    await page.locator('.signal-reverse').getByTestId(`copy-${name}`).first().click();
    assert.equal(await app.evaluate(()=>globalThis.__copiedPrice),value);
  }
  await page.locator('[data-testid="signal-card"]').screenshot({ path: path.join(root, '.artifacts', 'entry-sequence-details.png'), animations: 'disabled' });
  if(process.argv.includes('--risk')) {
    assert.match(await page.locator('.signal-reverse').getByTestId('signal-costs').first().innerText(),/R:R/);
    await page.locator('.signal-reverse').getByTestId('signal-risk').first().click();
    const dialog=page.getByRole('dialog'), risk=dialog.getByTestId('futures-risk');
    assert.equal(await risk.getByTestId('risk-entry').inputValue(),'110');
    assert.equal(await risk.getByTestId('risk-stopLoss').inputValue(),'94');
    assert.equal(await risk.getByTestId('risk-takeProfit').inputValue(),'142');
    await risk.locator('summary').click();
    for(const [key,value] of Object.entries({deposit:'20',riskPercent:'1',leverage:'20',entry:'100',stopLoss:'99.5',takeProfit:'101.3',entryFee:'0.05',exitFee:'0.05',slippage:'0',funding:'0',quantityStep:'0.01',minQuantity:'0.01',minNotional:'5'}))await risk.getByTestId('risk-'+key).fill(value);
    await page.waitForFunction(()=>document.querySelector('[data-testid=risk-result-quantity]')?.textContent==='0.33');
    assert.match(await risk.getByTestId('risk-result-margin').innerText(),/1,65/);
    assert.match(await risk.getByTestId('risk-result-loss').innerText(),/0,197918/);
    assert.match(await risk.getByTestId('risk-result-profit').innerText(),/0,395786/);
    await risk.getByTestId('risk-copy').click();assert.equal(await app.evaluate(()=>globalThis.__copiedPrice),'0.33');
    await risk.getByTestId('risk-minNotional').fill('34');await risk.getByRole('alert').waitFor();assert.equal(await risk.getByTestId('risk-copy').count(),0);
    await risk.getByTestId('risk-minNotional').fill('5');await risk.locator('summary').click();
    await dialog.screenshot({path:path.join(root,'.artifacts','futures-risk-signal.png')});
    await dialog.getByRole('button',{name:'Закрыть',exact:true}).click();
    await page.locator('.signal-reverse').getByTestId('signal-risk').first().click();
    assert.equal(await page.getByTestId('risk-riskPercent').inputValue(),'1');
    assert.equal(await page.getByTestId('risk-entry').inputValue(),'110','Reopening reads the current signal, not edited test prices');
    assert.equal(await page.getByTestId('risk-minNotional').inputValue(),'','Exchange limits must not leak between signals');
    // The inline signal estimate uses the same stored cost assumptions.
    await page.getByTestId('futures-risk').locator('summary').click();
    await page.getByTestId('risk-entryFee').fill('10');
    await page.getByTestId('risk-exitFee').fill('10');
    await page.getByRole('dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
    assert.match(await page.locator('.signal-reverse').getByTestId('signal-costs').first().innerText(),/Чистая прибыль меньше риска/);
    await page.locator('.signal-reverse').getByTestId('signal-costs').first().click();
    await page.getByTestId('futures-risk').waitFor();
    await page.getByRole('dialog').getByRole('button',{name:'Закрыть',exact:true}).click();
    console.log('Futures risk smoke passed: actual signal prefill, fees, margin, net target/loss, quantity copy, minimum guard, saved preferences, reset signal-specific fields.');
  }
  if(!testH1){await page.getByLabel('Младший период подтверждения').selectOption('M5');
  await page.waitForFunction(() => document.querySelectorAll('[data-entry-stage="waiting"]').length >= 3);
  assert.equal(await app.evaluate(() => globalThis.__chartSmoke.activeCount()), 6, 'Changing confirmation must release old streams');}
  if(testH1){assert.equal(await page.getByLabel('Младший период подтверждения').count(),0);console.log('H1/M5 preset passed: fixed frame selection, real H1 structure and M5 sequence, combined label, no legacy analyzers.');}
  assert.deepEqual(errors, []);
  if(testProtection)console.log('Protection integration passed: daily loss threshold blocks real analyzer entry sound, toast and Telegram; confirmed signal still archives. No actual trading or external messages.');
  else {if(testTelegram)console.log('Telegram smoke passed: UI setup and encrypted token, no verification/intermediate posts, real 3/3 archive-to-channel delivery in hidden window, correct prices, duplicate suppression. All Telegram traffic mocked.');
  console.log('Entry sequence smoke passed: hidden-window monitoring, silent intermediate stages, single confirmed-entry sound, archive persistence, no duplicates, real analyzers, dual streams, timeframe reset. Native entry gating is covered by unit tests; isolated profile keeps native notifications disabled.');}
} finally { await app?.close(); }


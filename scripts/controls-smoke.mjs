import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { _electron as electron } from 'playwright';
const root=fileURLToPath(new URL('..',import.meta.url));
const userData=await mkdtemp(path.join(os.tmpdir(),'traderapp-controls-'));
const env={...process.env,TRADERAPP_USER_DATA:userData};delete env.ELECTRON_RUN_AS_NODE;delete env.VITE_DEV_SERVER_URL;
const ru=JSON.parse(await readFile(path.join(root,'src/i18n/ru.json'),'utf8'));
const artifacts=path.join(root,'.artifacts');let app;const errors=[];
try {
  app=await electron.launch({args:['.'],cwd:root,env,timeout:30000});
  const page=await app.firstWindow();page.on('pageerror',e=>errors.push(e.message));await page.getByRole('heading',{level:1}).waitFor();
  assert.equal(await page.evaluate(()=>CSS.supports('appearance','base-select')),true,'Bundled Electron must support the themed native picker.');
  await page.evaluate(async()=>{for(const name of ['XM demo','Prop account · ұзын атау / длинное название'])await window.desktop.invoke('accounts:create',{name,broker:'XM',type:'real',currency:'USD',startingBalanceMinor:500000});});
  await page.getByRole('navigation').getByRole('button',{name:ru.navigation.accounts,exact:true}).click();
  await page.getByTestId('account-choice').first().waitFor();await mkdir(artifacts,{recursive:true});
  for(const width of [1440,980]){
    await app.evaluate(({BrowserWindow},width)=>BrowserWindow.getAllWindows()[0].setSize(width,960),width);
    await page.getByTestId('account-choice').first().scrollIntoViewIfNeeded();
    const dimensions=await page.getByTestId('account-choice').first().evaluate(el=>({radius:parseFloat(getComputedStyle(el).borderRadius),height:el.clientHeight,overflow:el.scrollWidth>el.clientWidth+1}));
    assert.equal(dimensions.radius,20);assert.equal(dimensions.overflow,false);assert.ok(dimensions.height<220);
    await page.screenshot({path:path.join(artifacts,`controls-accounts-${width}.png`)});
  }
  await app.evaluate(({BrowserWindow})=>BrowserWindow.getAllWindows()[0].setSize(1440,960));
  const account=page.getByTestId('topbar-account');await account.click();
  assert.equal(await account.evaluate(el=>el.matches(':open')),true);
  await page.screenshot({path:path.join(artifacts,'controls-account-menu.png')});
  await page.keyboard.press('Escape');assert.equal(await account.evaluate(el=>el.matches(':open')),false);
  const theme=page.getByTestId('topbar-theme');await theme.click();
  await page.screenshot({path:path.join(artifacts,'controls-theme-menu.png')});
  await theme.getByRole('option',{name:'День',exact:true}).click();
  await page.locator('html[data-theme="day"]').waitFor();
  const language=page.getByTestId('topbar-language');await language.click();
  await page.screenshot({path:path.join(artifacts,'controls-language-day.png')});
  await language.getByRole('option',{name:'Қазақша',exact:true}).click();await page.locator('html[lang="kk"]').waitFor();
  await language.focus();await page.keyboard.press('Space');await page.keyboard.press('Escape');assert.equal(await language.evaluate(el=>el===document.activeElement),true);
  await page.screenshot({path:path.join(artifacts,'controls-accounts-day.png')});
  await language.selectOption('ru');await page.locator('html[lang="ru"]').waitFor();
  await page.getByTestId('create-prop-account').click();
  const form=page.getByTestId('account-form');await form.locator('#account-currency').click();
  await form.locator('#account-currency').getByRole('option',{name:'EUR',exact:true}).click();
  assert.equal(await form.locator('#account-currency').inputValue(),'EUR');
  await form.locator('#account-currency').click();await page.keyboard.press('Escape');assert.equal(await form.isVisible(),true,'Escape closes picker before modal');
  await form.getByRole('button',{name:ru.accounts.cancel,exact:true}).click();
  assert.deepEqual(errors,[]);
  console.log('Controls smoke passed: card layout, two window sizes, themed pickers, mouse/keyboard, RU/KK, light/dark, modal selection and Escape.');
} finally {
  if(app)await app.close().catch(()=>{});
  if(path.dirname(path.resolve(userData))===path.resolve(os.tmpdir())&&path.basename(userData).startsWith('traderapp-controls-'))await rm(userData,{recursive:true,force:true,maxRetries:3}).catch(()=>{});
}

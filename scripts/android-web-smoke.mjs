import { chromium, devices } from 'playwright';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { preview } from 'vite';
const server = await preview({ configFile:'vite.mobile.config.ts', mode:'native', preview:{host:'127.0.0.1',port:4177,strictPort:true} });
const browser = await chromium.launch({headless:true,channel:'msedge'});
try {
  const context = await browser.newContext({...devices['iPhone 13'],defaultBrowserType:undefined});
  // Simulates Capacitor platform selection, not an Android device/plugin test.
  await context.addInitScript(() => { window.CapacitorCustomPlatform = { name: 'android' }; });
  await context.route('https://fapi.binance.com/**', route => route.fulfill({status:503,body:'Unavailable'}));
  const page = await context.newPage(); const errors=[]; const api=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().includes('/api/'))api.push(r.url());});
  await page.goto('http://127.0.0.1:4177');
  await page.getByRole('button',{name:'Баптаулар',exact:true}).click();
  await page.getByRole('heading',{name:'TraderApp · Android',exact:true}).waitFor();
  assert.equal(await page.getByRole('heading',{name:'iPhone-ға қосу'}).count(),0);
  await page.getByRole('button',{name:'Сигналдар',exact:true}).click();
  await page.getByText(/Алдымен Баптаулар/).waitFor();
  assert.deepEqual(api,[]);
  await page.getByRole('button',{name:'Риск',exact:true}).click();
  await page.getByLabel('Кіру бағасы',{exact:true}).fill('100');
  await page.getByLabel('Stop Loss',{exact:true}).fill('99');
  await page.getByLabel('Take Profit',{exact:true}).fill('103');
  await page.getByRole('button',{name:'Жоспарды журналға сақтау'}).click();
  await page.getByRole('button',{name:'Журнал',exact:true}).click();
  await page.getByText('1 жоспар · осы құрылғыда').waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await page.evaluate(async()=>(await navigator.serviceWorker.getRegistrations()).length),0);
  await mkdir('.artifacts/android',{recursive:true});
  await page.screenshot({path:'.artifacts/android/journal.png',fullPage:true});
  await page.reload();
  await page.getByRole('button',{name:'Журнал',exact:true}).click();
  await page.getByText('1 жоспар · осы құрылғыда').waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS native web bundle: 390px, local journal persistence, no SW, no unauthenticated bot requests, native settings. Plugins require real Android verification.');
} finally {await browser.close();await server.httpServer.close();}



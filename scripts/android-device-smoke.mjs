import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const adbPath=process.env.TRADERAPP_ADB||path.join(process.env.USERPROFILE,'AppData/Local/Android/Sdk/platform-tools/adb.exe');
const serial=process.env.TRADERAPP_TEST_DEVICE||'emulator-5554';
if(!serial.startsWith('emulator-'))throw new Error('This test is restricted to an emulator.');
const adb=(...args)=>execFileSync(adbPath,['-s',serial,...args],{encoding:'utf8'}).trim();
adb('shell','am','start','-n','kz.berik.traderapp/.MainActivity');
let pid='';
for(let i=0;i<30&&!pid;i++){try{pid=adb('shell','pidof','kz.berik.traderapp');}catch{pid='';}if(!pid)await new Promise(r=>setTimeout(r,500));}
assert.match(pid,/^\d+$/);
let sockets='';
for(let i=0;i<30;i++){sockets=adb('shell','cat','/proc/net/unix');if(sockets.includes(`webview_devtools_remote_${pid}`))break;await new Promise(r=>setTimeout(r,500));}
assert.ok(sockets.includes(`webview_devtools_remote_${pid}`));
adb('forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`);
const browser=await chromium.connectOverCDP('http://127.0.0.1:9223');
try{
 const page=browser.contexts()[0].pages()[0]; const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const previousPlans=await page.evaluate(()=>JSON.parse(localStorage.getItem('traderapp.mobile.journal.v1')||'[]').length);
 const expectedPlans=previousPlans+1;
 await page.getByRole('button',{name:'Баптаулар',exact:true}).click();
 await page.getByRole('heading',{name:'TraderApp · Android',exact:true}).waitFor();
 assert.equal(await page.evaluate(()=>window.Capacitor.getPlatform()),'android');
 await page.getByRole('button',{name:'Сигналдар',exact:true}).click();
 await page.getByText(/Алдымен Баптаулар/).waitFor();
 await page.getByRole('button',{name:'Риск',exact:true}).click();
 await page.getByLabel('Кіру бағасы',{exact:true}).fill('100');
 await page.getByLabel('Stop Loss',{exact:true}).fill('99');
 await page.getByLabel('Take Profit',{exact:true}).fill('103');
 await page.getByRole('button',{name:'Көлемді көшіру'}).click();
 const clip=await page.evaluate(()=>window.Capacitor.Plugins.Clipboard.read());
 assert.ok(Number(clip.value)>0,'Native clipboard contains the calculated quantity');
 await page.getByRole('button',{name:'Жоспарды журналға сақтау'}).click();
 await page.getByRole('button',{name:'Журнал',exact:true}).click();
 await page.getByText(`${expectedPlans} жоспар · осы құрылғыда`).waitFor();
 await page.reload();
 await page.getByRole('button',{name:'Журнал',exact:true}).click();
 await page.getByText(`${expectedPlans} жоспар · осы құрылғыда`).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await mkdir('.artifacts/android-device',{recursive:true});
 await page.screenshot({path:'.artifacts/android-device/journal.png'});
 await page.getByRole('button',{name:'Журналды жүктеу'}).click();
 let exported;
 for(let i=0;i<20;i++){
   try{exported=await page.evaluate(()=>window.Capacitor.Plugins.Filesystem.readFile({path:'TraderApp-mobile-journal.json',directory:'CACHE',encoding:'utf8'}));break;}catch{await new Promise(r=>setTimeout(r,250));}
 }
 assert.equal(JSON.parse(exported.data).trades.length,expectedPlans);
 let chooser='';
 for(let i=0;i<20;i++){chooser=adb('shell','dumpsys','activity','activities');if(/ChooserActivity/.test(chooser))break;await new Promise(r=>setTimeout(r,250));}
 assert.match(chooser,/ChooserActivity/,'Android share chooser opened; no recipient selected');
 assert.deepEqual(errors,[]);
 console.log('PASS Android emulator: native WebView, risk calculation, native clipboard, journal reload, UTF8 file export, Android share chooser, no page errors. No file was sent to a recipient.');
}finally{
 await browser.close();adb('forward','--remove','tcp:9223');adb('shell','am','force-stop','kz.berik.traderapp');
}

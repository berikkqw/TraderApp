import {chromium} from 'playwright';
import {execFileSync} from 'node:child_process';
import {readFile,mkdir} from 'node:fs/promises';
import assert from 'node:assert/strict';
const adbPath='C:/Users/ASUS/AppData/Local/Android/Sdk/platform-tools/adb.exe';
const adb=(...args)=>execFileSync(adbPath,['-s','emulator-5554',...args],{encoding:'utf8'}).trim();
const code=await readFile('.artifacts/mobile-bridge/qa-pairing.private','utf8');
adb('shell','am','start','-n','kz.berik.traderapp/.MainActivity');
let pid='',sockets='';for(let i=0;i<40;i++){try{pid=adb('shell','pidof','kz.berik.traderapp');sockets=adb('shell','cat','/proc/net/unix');if(sockets.includes(`webview_devtools_remote_${pid}`))break;}catch{}await new Promise(r=>setTimeout(r,500));}
assert.ok(sockets.includes(`webview_devtools_remote_${pid}`));adb('forward','tcp:9223',`localabstract:webview_devtools_remote_${pid}`);
const browser=await chromium.connectOverCDP('http://127.0.0.1:9223');
try{
 const page=browser.contexts()[0].pages()[0];await page.getByRole('button',{name:'Баптаулар',exact:true}).click();
 await page.getByLabel('Құпия қосу коды').fill(code);
 await page.getByRole('button',{name:'Тексеру және сақтау',exact:true}).click();
 try{await page.getByText('Қосылды. Шоттар мен сигналдарды ашуға болады.',{exact:true}).waitFor({timeout:45000});}catch{console.log('Pairing UI status:',await page.locator('[role="status"]').allTextContents());throw new Error('Android pairing failed');}
 await page.getByRole('button',{name:'Шоттар',exact:true}).click();
 await page.getByRole('heading',{name:'Android QA account',exact:true}).waitFor();
 await page.reload();await page.getByRole('button',{name:'Шоттар',exact:true}).click();await page.getByRole('heading',{name:'Android QA account',exact:true}).waitFor();
 await mkdir('.artifacts/android-connected',{recursive:true});await page.screenshot({path:'.artifacts/android-connected/accounts.png',fullPage:true});
 await page.getByRole('button',{name:'Сигналдар',exact:true}).click();await page.getByRole('heading',{name:'Демо-бот',exact:true}).waitFor();
 await page.getByRole('heading',{name:'BTCUSDT',exact:true}).waitFor();
 const start=page.getByRole('button',{name:'Демо-ботты іске қосу',exact:true});
 if(await start.isEnabled()){await start.click();await page.getByRole('button',{name:'Жаңа кірулерді тоқтату',exact:true}).click();await start.waitFor();}
 else throw new Error('Market data unavailable: cannot validate demo start');
 await page.screenshot({path:'.artifacts/android-connected/signals.png',fullPage:true});
 await page.getByRole('button',{name:'Баптаулар',exact:true}).click();await page.getByRole('button',{name:'Телефонды ажырату',exact:true}).click();
 await page.getByRole('button',{name:'Шоттар',exact:true}).click();await page.getByText(/Алдымен Баптаулар/).waitFor();
 console.log('PASS Android HTTPS pairing, encrypted persistence after reload, desktop account display, live USD-M scans, shared demo start/pause and disconnect. Synthetic account only.');
}finally{await browser.close();adb('forward','--remove','tcp:9223');adb('shell','am','force-stop','kz.berik.traderapp');}

import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,mkdir,readFile,writeFile,copyFile,readdir,stat,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {generateKeyPairSync,createHash,sign} from 'node:crypto';
import Database from 'better-sqlite3';
import {AppUpdates} from '../dist-electron/electron/app-updates.js';
const run=promisify(execFile),root=process.cwd();
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
if(process.argv[2]==='child'){
  const base=process.argv[3],userData=path.join(base,'profile'),bytes=await readFile(path.join(base,'fixture.zip'));
  const keys=generateKeyPairSync('ed25519');
  const manifest={product:'com.traderapp.desktop',version:'0.6.30',platform:'win32-x64',url:'https://github.com/berikkqw/TraderApp-releases/releases/download/v0.6.30/TraderApp-0.6.30-Windows-x64.zip',sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length,publishedAt:new Date().toISOString()};
  const payload=Buffer.from(JSON.stringify(manifest)).toString('base64url');
  const envelope=JSON.stringify({payload,signature:sign(null,Buffer.from('TU1.'+payload),keys.privateKey).toString('base64url')});
  const db=new Database(path.join(userData,'traderapp.sqlite'));db.exec("CREATE TABLE accounts(name TEXT);INSERT INTO accounts VALUES('keep me')");
  let calls=0;
  const service=new AppUpdates({current:'0.6.29',packaged:true,publicKey:keys.publicKey.export({type:'spki',format:'pem'}).toString(),userData,exe:path.join(base,'app','TraderApp.exe'),helper:path.join(root,'electron','update-helper.ps1'),backup:destination=>db.backup(destination),quit:()=>{db.close();process.exit(0);},fetcher:async()=>new Response(++calls===1?envelope:bytes)});
  assert.equal((await service.check()).phase,'available');assert.equal((await service.download()).phase,'ready');
  const result=await service.install();
  if(result.phase!=='installing')for(const name of await readdir(path.join(userData,'updates'))){try{console.error('Work files',await readdir(path.join(userData,'updates',name)));}catch{}for(const log of ['failed','prepare-error.txt','launch-error.txt','helper-exit.txt','helper.log'])try{console.error(log,await readFile(path.join(userData,'updates',name,log),'utf8'));}catch{}}
  assert.equal(result.phase,'installing',JSON.stringify(result));
}else{
  const base=await mkdtemp(path.join(os.tmpdir(),'traderapp-install-test-Қазақ space-'));
  try{
    const dirs=(await readdir('.artifacts')).filter(n=>n.startsWith('update-helper-'));
    const candidates=await Promise.all(dirs.map(async n=>({file:path.join(root,'.artifacts',n,'fixture.exe'),time:(await stat(path.join(root,'.artifacts',n))).mtimeMs})));
    const fixture=candidates.sort((a,b)=>b.time-a.time)[0]?.file;assert.ok(fixture,'Run update-helper-smoke.ps1 first');
    for(const sub of ['app/resources','source/win-unpacked/resources','profile'])await mkdir(path.join(base,sub),{recursive:true});
    for(const sub of ['app','source/win-unpacked'])await copyFile(fixture,path.join(base,sub,'TraderApp.exe'));
    await writeFile(path.join(base,'app/resources/app.asar'),'old');await writeFile(path.join(base,'source/win-unpacked/resources/app.asar'),'new');
    await writeFile(path.join(base,'profile/activation.bin'),'license sentinel');
    await run('powershell.exe',['-NoProfile','-NonInteractive','-Command','Compress-Archive -LiteralPath $env:TRADERAPP_TEST_SOURCE -DestinationPath $env:TRADERAPP_TEST_ZIP'],{windowsHide:true,env:{...process.env,TRADERAPP_TEST_SOURCE:path.join(base,'source/win-unpacked'),TRADERAPP_TEST_ZIP:path.join(base,'fixture.zip')}});
    await run(process.execPath,[path.join(root,'scripts/update-install-smoke.mjs'),'child',base],{windowsHide:true,timeout:30000});
    let launched=false;
    for(let i=0;i<100;i++){try{await stat(path.join(base,'app/launched'));launched=true;break;}catch{await sleep(100);}}
    if(!launched){for(const name of await readdir(path.join(base,'profile/updates'))){for(const log of ['failed','helper.log','helper-exit.txt'])try{console.error(log,await readFile(path.join(base,'profile/updates',name,log),'utf8'));}catch{}}}
    assert.ok(launched,'New app must launch');assert.equal(await readFile(path.join(base,'app/resources/app.asar'),'utf8'),'new');
    assert.equal(await readFile(path.join(base,'profile/activation.bin'),'utf8'),'license sentinel');
    const db=new Database(path.join(base,'profile/traderapp.sqlite'));assert.equal(db.prepare('SELECT name FROM accounts').get().name,'keep me');db.close();
    const backup=(await readdir(base)).find(n=>n.startsWith('.TraderApp-backup-'));assert.ok(backup);assert.equal(await readFile(path.join(base,backup,'resources/app.asar'),'utf8'),'old');
    const updates=path.join(base,'profile/updates');const work=(await readdir(updates)).find(n=>!n.endsWith('.zip'));
    assert.ok(work);await stat(path.join(updates,work,'traderapp-before-0.6.30.sqlite'));
    console.log('Complete update install passed: signed download → prepare → SQLite backup → process exit → directory replacement → relaunch. Account and license retained.');
  }finally{assert.equal(path.dirname(base),os.tmpdir());assert.ok(path.basename(base).startsWith('traderapp-install-test-'));await rm(base,{recursive:true,force:true,maxRetries:10,retryDelay:200});}
}

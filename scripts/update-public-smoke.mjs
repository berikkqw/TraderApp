import assert from 'node:assert/strict';
import {mkdtemp,readFile,readdir,stat,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {AppUpdates,fileHash} from '../dist-electron/electron/app-updates.js';
import {verifyUpdateManifest} from '../dist-electron/electron/update-manifest.js';
const userData=await mkdtemp(path.join(os.tmpdir(),'traderapp-update-public-'));
const current=JSON.parse(await readFile('package.json','utf8')).version;
const publicKey=await readFile('build-resources/license-public.pem','utf8');
const options={publicKey,userData,exe:path.join(userData,'unused.exe'),helper:'unused',backup:async()=>{},quit:()=>{throw new Error('Must not install in network test');}};
const latest=new AppUpdates({...options,current,packaged:false});
const previous=new AppUpdates({...options,current:'0.6.29',packaged:true});
try {
  const status=await latest.check();assert.equal(status.phase,'current',JSON.stringify(status));
  const available=await previous.check();assert.equal(available.phase,'available');assert.equal(available.available,current);
  console.log('Public release manifest verified; downloading authenticated ZIP…');
  const download=await previous.download();assert.equal(download.phase,'ready',JSON.stringify(download));assert.equal(download.percent,100);
  const manifest=verifyUpdateManifest(await readFile(`release/TraderApp-${current}-Windows/traderapp-update.json`,'utf8'),publicKey);
  const cache=path.join(userData,'updates');const files=await readdir(cache);assert.equal(files.length,1);
  const file=path.join(cache,files[0]);assert.equal((await stat(file)).size,manifest.bytes);assert.equal(await fileHash(file),manifest.sha256);
  console.log('GitHub updater passed: current version, older-version offer, full download, Ed25519 signature, exact size and SHA256. No installation performed.');
}finally{
  latest.dispose();previous.dispose();
  assert.equal(path.dirname(userData),os.tmpdir());assert.ok(path.basename(userData).startsWith('traderapp-update-public-'));
  await rm(userData,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}

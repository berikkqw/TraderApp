import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, readFile, realpath, writeFile, access, open, unlink } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import path from 'node:path';
import { promisify } from 'node:util';
import { updateManifestUrl, type UpdateManifest, type UpdateState } from '../shared/appUpdates.js';
import { newerVersion, verifyUpdateManifest } from './update-manifest.js';
const execute = promisify(execFile);
const powershell = path.join(process.env.SystemRoot ?? 'C:\\Windows','System32/WindowsPowerShell/v1.0/powershell.exe');
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve,ms));
export async function fileHash(file: string): Promise<string> {
  const hash=createHash('sha256'); for await(const part of createReadStream(file)) hash.update(part); return hash.digest('hex');
}
export class AppUpdates {
  private state: UpdateState;
  private manifest: UpdateManifest | null = null;
  private busy = false;
  private archive: string | null = null;
  private controller: AbortController | null = null;
  constructor(private options: { current: string; packaged: boolean; publicKey: string; userData: string; exe: string; helper: string; backup(destination: string): Promise<unknown>; quit(): void; fetcher?: typeof fetch }) {
    this.state={current:options.current,packaged:options.packaged,available:null,phase:'idle',percent:0,error:null,checkedAt:null};
  }
  snapshot(): UpdateState { return {...this.state}; }
  private fail(error: unknown) {
    const code=error instanceof Error ? error.message : '';
    this.state.phase='error'; this.state.error=['invalid','filesystem','development','install'].includes(code) ? code as UpdateState['error'] : 'network';
  }
  async check(): Promise<UpdateState> {
    if(this.busy || this.state.phase==='ready' || this.state.phase==='installing')return this.snapshot();
    this.busy=true;this.state.phase='checking';this.state.error=null;this.manifest=null;this.state.available=null;
    this.controller=new AbortController();const timeout=setTimeout(()=>this.controller?.abort(),20000);
    try {
      const response=await (this.options.fetcher??fetch)(updateManifestUrl,{signal:this.controller.signal});
      if(!response.ok || !response.body)throw new Error('network');
      const reader=response.body.getReader();let raw='';const decoder=new TextDecoder();
      try {for(;;){const {done,value}=await reader.read();if(done)break;raw+=decoder.decode(value,{stream:true});if(raw.length>16384){await reader.cancel();throw new Error('invalid');}}}finally{reader.releaseLock();}
      const manifest=verifyUpdateManifest(raw,this.options.publicKey);
      this.state.checkedAt=new Date().toISOString();this.state.percent=0;
      if(newerVersion(manifest.version,this.options.current)){this.manifest=manifest;this.state.available=manifest.version;this.state.phase='available';}
      else this.state.phase='current';
    }catch(error){this.fail(error);}finally{clearTimeout(timeout);this.controller=null;this.busy=false;}
    return this.snapshot();
  }
  async download(): Promise<UpdateState> {
    if(this.busy || !this.manifest || this.state.phase==='ready' || this.state.phase==='installing')return this.snapshot();
    if(!this.options.packaged){this.fail(new Error('development'));return this.snapshot();}
    this.busy=true;this.state.phase='downloading';this.state.error=null;this.state.percent=0;
    this.controller=new AbortController();const timeout=setTimeout(()=>this.controller?.abort(),15*60000);
    let target: string | null=null;
    try {
      const m=this.manifest;
      const cache=path.join(this.options.userData,'updates');await mkdir(cache,{recursive:true});
      target=path.join(cache,`download-${randomUUID()}.zip`);
      const response=await (this.options.fetcher??fetch)(m.url,{signal:this.controller.signal});
      if(!response.ok || !response.body)throw new Error('network');
      const file=await open(target,'wx');const reader=response.body.getReader();const hash=createHash('sha256');let received=0;
      try {for(;;){const {done,value}=await reader.read();if(done)break;received+=value.byteLength;if(received>m.bytes){await reader.cancel();throw new Error('invalid');}hash.update(value);await file.writeFile(value);this.state.percent=Math.floor(received/m.bytes*100);}}
      finally{reader.releaseLock();await file.close();}
      if(received!==m.bytes || hash.digest('hex')!==m.sha256)throw new Error('invalid');
      this.archive=target;this.state.phase='ready';this.state.percent=100;
    }catch(error){if(target)await unlink(target).catch(()=>{});this.fail(error);}finally{clearTimeout(timeout);this.controller=null;this.busy=false;}
    return this.snapshot();
  }
  async install(): Promise<UpdateState> {
    if(this.busy || this.state.phase!=='ready' || !this.archive || !this.manifest)return this.snapshot();
    this.busy=true;this.state.error=null;this.state.phase='installing';
    try {
      if(!this.options.packaged || process.platform!=='win32')throw new Error('development');
      if(await fileHash(this.archive)!==this.manifest.sha256)throw new Error('invalid');
      const root=path.dirname(this.options.exe), parent=path.dirname(root);
      if(root===parent || (await lstat(root)).isSymbolicLink() || (await realpath(root)).toLowerCase()!==path.resolve(root).toLowerCase())throw new Error('filesystem');
      const user=path.resolve(this.options.userData).toLowerCase();
      if(user===root.toLowerCase() || user.startsWith(root.toLowerCase()+path.sep))throw new Error('filesystem');
      await access(path.join(root,'resources','app.asar'));
      const id=randomUUID(),stage=path.join(parent,`.TraderApp-update-${id}`),backup=path.join(parent,`.TraderApp-backup-${this.options.current}-${id}`);
      await mkdir(stage); // Tests write permission before closing the app.
      const work=path.join(this.options.userData,'updates',id);await mkdir(work,{recursive:true});
      const helper=path.join(work,'apply-update.ps1');await writeFile(helper,await readFile(this.options.helper),{flag:'wx'});
      const planFile=path.join(work,'plan.json');
      await writeFile(planFile,JSON.stringify({root,stage,backup,archive:this.archive,sha256:this.manifest.sha256,pid:process.pid,work}),{flag:'wx'});
      try {await execute(powershell,['-NoProfile','-NonInteractive','-File',helper,'-Mode','Prepare','-PlanFile',planFile],{windowsHide:true,timeout:180000,maxBuffer:4096});}catch(error){
        await writeFile(path.join(work,'prepare-error.txt'),String((error as {stderr?:string}).stderr??'Preparation failed').slice(0,4096)).catch(()=>{});
        throw new Error('install',{cause:error});
      }
      // SQLite online backup is consistent even when WAL is enabled. User files are never moved.
      try {await this.options.backup(path.join(work,`traderapp-before-${this.manifest.version}.sqlite`));}catch{throw new Error('filesystem');}
      // Start-Process owns an independent hidden Windows process. A Node-detached
      // PowerShell process may exit immediately without executing its -File script.
      const launch = `$ErrorActionPreference='Stop'; $arguments=@('-NoProfile','-NonInteractive','-File',('"'+$env:TRADERAPP_UPDATE_HELPER+'"'),'-Mode','Install','-PlanFile',('"'+$env:TRADERAPP_UPDATE_PLAN+'"')); Start-Process -FilePath $env:TRADERAPP_UPDATE_SHELL -ArgumentList $arguments -WindowStyle Hidden`;
      try {await execute(powershell,['-NoProfile','-NonInteractive','-Command',launch],{windowsHide:true,timeout:15000,maxBuffer:4096,env:{...process.env,TRADERAPP_UPDATE_HELPER:helper,TRADERAPP_UPDATE_PLAN:planFile,TRADERAPP_UPDATE_SHELL:powershell}});}catch{throw new Error('install');}
      let ready=false;
      for(let i=0;i<150;i++){try{await access(path.join(work,'waiting'));ready=true;break;}catch{await pause(100);}}
      if(!ready){await writeFile(path.join(work,'aborted'),'Handshake timed out');throw new Error('install');}
      setTimeout(()=>this.options.quit(),250);
    }catch(error){this.fail(error);}finally{this.busy=false;}
    return this.snapshot();
  }
  dispose(){this.controller?.abort();}
}

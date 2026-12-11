import { generateKeyPairSync, sign, createHash } from 'node:crypto';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { describe, it, expect, vi } from 'vitest';
import { verifyUpdateManifest, newerVersion } from './update-manifest';
import { AppUpdates } from './app-updates';
const keys=generateKeyPairSync('ed25519');const publicKey=keys.publicKey.export({type:'spki',format:'pem'}).toString();
const archive=Buffer.from('fixture update');
const manifest={product:'com.traderapp.desktop',version:'0.6.31',platform:'win32-x64',url:'https://github.com/berikkqw/TraderApp-releases/releases/download/v0.6.31/TraderApp-0.6.31-Windows-x64.zip',sha256:createHash('sha256').update(archive).digest('hex'),bytes:archive.length,publishedAt:'2026-11-26T00:00:00Z'};
function envelope(value=manifest,prefix='TU1.') {const payload=Buffer.from(JSON.stringify(value)).toString('base64url');return JSON.stringify({payload,signature:sign(null,Buffer.from(prefix+payload),keys.privateKey).toString('base64url')});}
describe('signed update metadata',()=>{
  it('authenticates the release and rejects changed data or license signatures',()=>{expect(verifyUpdateManifest(envelope(),publicKey)).toEqual(manifest);const raw=JSON.parse(envelope());raw.payload=Buffer.from(JSON.stringify({...manifest,version:'9.0.0'})).toString('base64url');expect(()=>verifyUpdateManifest(JSON.stringify(raw),publicKey)).toThrow('invalid');expect(()=>verifyUpdateManifest(envelope(manifest,'TA1.'),publicKey)).toThrow('invalid');});
  it.each([{url:'https://evil.invalid/a.zip'},{platform:'linux'},{bytes:2**31},{version:'0.6.31-beta'},{sha256:'bad'},{product:'other'}])('rejects unsupported signed metadata %j',change=>expect(()=>verifyUpdateManifest(envelope({...manifest,...change}),publicKey)).toThrow('invalid'));
  it('compares numeric versions and prevents downgrade',()=>{expect(newerVersion('0.6.31','0.6.30')).toBe(true);expect(newerVersion('0.10.0','0.9.99')).toBe(true);expect(newerVersion('0.6.30','0.6.30')).toBe(false);expect(newerVersion('0.6.29','0.6.30')).toBe(false);expect(newerVersion('bad','0.6.30')).toBe(false);});
});
describe('updater state machine',()=>{
  async function fixture(test:(service:AppUpdates,fetcher:ReturnType<typeof vi.fn<typeof fetch>>,root:string)=>Promise<void>,current='0.6.30',packaged=true){
    const root=await mkdtemp(path.join(os.tmpdir(),'traderapp-updates-test-'));
    const fetcher=vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(envelope())).mockResolvedValue(new Response(archive));
    const service=new AppUpdates({current,packaged,publicKey,userData:root,exe:path.join(root,'TraderApp.exe'),helper:'unused',backup:async()=>{},quit:()=>{},fetcher});
    try{await test(service,fetcher,root);}finally{service.dispose();await rm(root,{recursive:true,force:true});}
  }
  it('never downloads until requested, then validates SHA256 and size',()=>fixture(async(s,f)=>{expect((await s.check()).phase).toBe('available');expect(f).toHaveBeenCalledTimes(1);expect((await s.download()).phase).toBe('ready');expect(s.snapshot().percent).toBe(100);expect(f).toHaveBeenCalledTimes(2);}));
  it('does not install when merely checking',()=>fixture(async(s,f)=>{expect((await s.install()).phase).toBe('idle');expect(f).not.toHaveBeenCalled();}));
  it('reports current version instead of offering a downgrade',()=>fixture(async(s,f)=>{expect((await s.check()).phase).toBe('current');await s.download();expect(f).toHaveBeenCalledTimes(1);},'0.6.32'));
  it('blocks corrupt archives without becoming ready',()=>fixture(async(s,f)=>{await s.check();f.mockResolvedValue(new Response(Buffer.from('corrupt')));expect(await s.download()).toMatchObject({phase:'error',error:'invalid'});}));
  it('does not leak transport errors and permits retry',()=>fixture(async(s,f)=>{f.mockReset().mockRejectedValueOnce(new Error('SECRET TOKEN')).mockResolvedValue(new Response(envelope()));expect(await s.check()).toMatchObject({phase:'error',error:'network'});expect(JSON.stringify(s.snapshot())).not.toContain('SECRET');expect((await s.check()).phase).toBe('available');}));
  it('prevents duplicate concurrent requests',()=>fixture(async(s,f)=>{let resolve!:(r:Response)=>void;f.mockReset().mockImplementation(()=>new Promise(r=>{resolve=r;}));const p=s.check();expect((await s.check()).phase).toBe('checking');resolve(new Response(envelope()));await p;expect(f).toHaveBeenCalledTimes(1);}));
  it('prevents development build installation',()=>fixture(async(s)=>{await s.check();expect((await s.download()).error).toBe('development');},'0.6.30',false));
  it('ships a helper without execution-policy bypass or forced process kills',async()=>{const helper=await readFile(new URL('./update-helper.ps1',import.meta.url),'utf8');expect(helper).not.toMatch(/ExecutionPolicy|Stop-Process|Remove-Item/);expect(helper).toContain('Move-Item -LiteralPath $backup -Destination $root');});
});

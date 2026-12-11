import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LocalAI, validateLocalRequest, stopLocalProcess, readOllamaDownload } from './local-ai.js';
import type { ChildProcess } from 'node:child_process';
import { AssistantService } from './assistant.js';
import { openDatabase } from './db.js';
import { defaultPersonalization, parsePersonalization } from '../shared/assistantPersonalization.js';

const { spawnMock }=vi.hoisted(()=>({spawnMock:vi.fn()}));
vi.mock('node:child_process',()=>({spawn:spawnMock}));
let root:string, engine:LocalAI;
function processMock(){const child=Object.assign(new EventEmitter(),{stdout:new PassThrough(),stderr:new PassThrough(),stdin:new PassThrough(),kill:vi.fn()});spawnMock.mockReturnValue(child);return child;}
beforeEach(()=>{root=mkdtempSync(path.join(os.tmpdir(),'traderapp-local-test-'));engine=new LocalAI(root,vi.fn().mockResolvedValue(new Response(JSON.stringify({models:[{name:'qwen3:4b'},{name:'bad-cloud'},{name:'../ bad'}]}))));spawnMock.mockReset();});
afterEach(()=>{engine.dispose();rmSync(root,{recursive:true,force:true});vi.useRealTimers();});
function installed(){mkdirSync(path.dirname(engine.python),{recursive:true});writeFileSync(engine.python,'');writeFileSync(path.join(root,'small.ready'),'1');}
describe('local voice lifecycle',()=>{
  it('stops only its own Windows subprocess tree',()=>{
    const child=Object.assign(processMock(),{pid:43210,exitCode:null});
    stopLocalProcess(child as unknown as ChildProcess);
    if(process.platform==='win32')expect(spawnMock).toHaveBeenCalledWith('taskkill',['/PID','43210','/T','/F'],{windowsHide:true,shell:false,stdio:'ignore'});
    else expect(child.kill).toHaveBeenCalled();
  });
  it.each([null,{}, {action:'execute',model:'small'}, {action:'download',model:'../../bad'}, {action:'install',model:'large'}])('rejects untrusted commands %j',raw=>expect(()=>validateLocalRequest(raw)).toThrow('INVALID_REQUEST'));
  it('allows only the two explicit local chat downloads',()=>{
    expect(validateLocalRequest({action:'pull',model:'small',chatModel:'qwen3:4b'}).chatModel).toBe('qwen3:4b');
    expect(()=>validateLocalRequest({action:'pull',model:'small',chatModel:'qwen3:0.6b'})).toThrow('INVALID_REQUEST');
    expect(()=>validateLocalRequest({action:'pull',model:'small',chatModel:'unknown-cloud'})).toThrow('INVALID_REQUEST');
  });
  it('lists local models without leaking cloud models or arbitrary paths',async()=>{expect(await engine.status()).toMatchObject({models:['qwen3:4b'],readyModels:[],voiceInstalled:false});});
  it('pulls only the fixed free model from the loopback daemon',async()=>{
    const fetcher=vi.fn(async(input:unknown)=>new Response(JSON.stringify(String(input).endsWith('/pull')?{status:'success'}:{models:[]})));
    engine.dispose();engine=new LocalAI(root,fetcher);
    await engine.command({action:'pull',model:'small'});
    await vi.waitFor(async()=>expect((await engine.status()).phase).toBe('idle'));
    const call=fetcher.mock.calls.find(c=>String(c[0]).endsWith('/pull'));
    expect(call?.[0]).toBe('http://127.0.0.1:11434/api/pull');
    expect((fetcher.mock.calls as unknown as [string,RequestInit][]).find(c=>c[0].endsWith('/pull'))?.[1]).toMatchObject({body:JSON.stringify({model:'qwen3:4b',stream:true}),redirect:'error'});
  });
  it('handles absent dependencies without spawning or downloading anything',async()=>{
    await expect(engine.transcribe(new Uint8Array(),'ru','small',new AbortController().signal)).rejects.toThrow('LOCAL_VOICE_MISSING');
    expect(spawnMock).not.toHaveBeenCalled();
    installed();await expect(engine.transcribe(new Uint8Array(),'ru','base',new AbortController().signal)).rejects.toThrow('LOCAL_MODEL_MISSING');
  });
  it('reuses a local CPU worker and releases it after idle time',async()=>{
    vi.useFakeTimers();installed();const child=processMock();
    const result=engine.transcribe(new Uint8Array([1]),'kk','small',new AbortController().signal);
    child.stdout.write('{"text":"Кайто жоспар жаз"}\n');expect(await result).toEqual({text:'Кайто жоспар жаз'});
    const next=engine.transcribe(new Uint8Array([2]),'ru','small',new AbortController().signal);
    child.stdout.write('{"text":""}\n');expect(await next).toEqual({text:''});expect(spawnMock).toHaveBeenCalledTimes(1);
    expect(spawnMock.mock.calls[0][2]).toMatchObject({shell:false,windowsHide:true,env:{HF_HUB_OFFLINE:'1'}});
    await vi.advanceTimersByTimeAsync(120001);expect(child.kill).toHaveBeenCalled();
  });
  it('cancels and rejects concurrent recordings',async()=>{
    installed();const child=processMock(),controller=new AbortController();const pending=engine.transcribe(new Uint8Array(),'auto','small',controller.signal);
    await expect(engine.transcribe(new Uint8Array(),'ru','small',controller.signal)).rejects.toThrow('BUSY');
    const assertion=expect(pending).rejects.toThrow('CANCELLED');controller.abort();await assertion;expect(child.kill).toHaveBeenCalled();
  });
  it('handles worker crashes and starts a fresh worker next time',async()=>{
    installed();const child=processMock();const result=engine.transcribe(new Uint8Array(),'ru','small',new AbortController().signal);const assertion=expect(result).rejects.toThrow('LOCAL_VOICE_FAILED');child.emit('exit',1);await assertion;
    const second=processMock();const next=engine.transcribe(new Uint8Array(),'ru','small',new AbortController().signal);second.stdout.write('{"text":"hello"}\n');expect(await next).toEqual({text:'hello'});
  });
  it.each(['not JSON\n','{"text":7}\n','{"error":"secret traceback"}\n','x'.repeat(32001)])('rejects malformed bounded worker output',async output=>{
    installed();const child=processMock();const result=engine.transcribe(new Uint8Array(),'ru','small',new AbortController().signal);const assertion=expect(result).rejects.toThrow('INVALID_RESPONSE');child.stdout.write(output);await assertion;
  });
  it('times out hung inference and kills its worker',async()=>{
    vi.useFakeTimers();installed();const child=processMock();const result=expect(engine.transcribe(new Uint8Array(),'ru','small',new AbortController().signal)).rejects.toThrow('TIMEOUT');await vi.advanceTimersByTimeAsync(180001);await result;expect(child.kill).toHaveBeenCalled();
  });
});
describe('free service integration',()=>{
  it('parses split download progress and requires a final success',async()=>{
    const progress=vi.fn(),encoder=new TextEncoder();
    const stream=new ReadableStream({start(c){c.enqueue(encoder.encode('{"total":1000,"completed":2'));c.enqueue(encoder.encode('50}\n{"status":"success"}\n'));c.close();}});
    await readOllamaDownload(new Response(stream),progress);expect(progress.mock.calls).toEqual([[25],[100]]);
  });
  it.each(['{"status":"pulling"}\n','{"error":"failed"}\n','null\n','x'.repeat(64001)])('rejects incomplete or malformed downloads',async text=>{
    await expect(readOllamaDownload(new Response(text),vi.fn())).rejects.toThrow();
  });
  it('defaults to local and validates speech settings',()=>{
    expect(parsePersonalization(defaultPersonalization).speechProvider).toBe('local');
    expect(()=>parsePersonalization({...defaultPersonalization,speechProvider:'evil'})).toThrow();
    expect(()=>parsePersonalization({...defaultPersonalization,whisperModel:'../model'})).toThrow();
  });
  it('does not need secureStorage, a key, or external fetch for local audio; never falls back',async()=>{
    const db=openDatabase(':memory:'),fetcher=vi.fn(),transcribe=vi.fn().mockResolvedValue({text:'Жоспар жаз'});
    const local={command:vi.fn(),dispose:vi.fn(),transcribe};
    const service=new AssistantService(db,{available:()=>false,encrypt:()=>{throw Error();},decrypt:()=>{throw Error();}},{snapshot:vi.fn()},fetcher,Date.now,local);
    const audio=new Uint8Array([0x1a,0x45,0xdf,0xa3,...Array(20).fill(0)]);
    try{
      await expect(service.transcribe({audio,mimeType:'audio/webm'})).rejects.toThrow('NOT_CONFIGURED');
      service.personalize({...defaultPersonalization,microphoneEnabled:true,recognitionLanguage:'kk'});
      expect(await service.transcribe({audio,mimeType:'audio/webm'})).toEqual({text:'Жоспар жаз'});
      expect(transcribe).toHaveBeenCalledWith(audio,'kk','small',expect.any(AbortSignal),'');
      transcribe.mockRejectedValue(new Error('LOCAL_MODEL_MISSING'));
      await expect(service.transcribe({audio,mimeType:'audio/webm'})).rejects.toThrow('LOCAL_MODEL_MISSING');
      expect(fetcher).not.toHaveBeenCalled();expect(service.state().messages).toEqual([]);
    }finally{service.dispose();db.close();}expect(local.dispose).toHaveBeenCalled();
  });
});

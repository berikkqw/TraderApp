import { spawn, type ChildProcess, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LocalAIRequest, LocalAIStatus, WhisperModel } from '../shared/localAI.js';
import { whisperModels } from '../shared/localAI.js';
import { boundedJson } from './assistant-audio.js';

export async function readOllamaDownload(response: Response, progress:(percent:number)=>void) {
  if(!response.ok||!response.body)throw new Error('LOCAL_DOWNLOAD_FAILED');
  const reader=response.body.getReader(),decoder=new TextDecoder();let pending='',success=false,largest=0;
  const line=(text:string)=>{
    if(!text.trim())return;
    const value=JSON.parse(text);
    if(!value||typeof value!=='object'||value.error)throw new Error('LOCAL_DOWNLOAD_FAILED');
    if(typeof value.total==='number'&&Number.isFinite(value.total)&&value.total>=largest&&value.total>0&&typeof value.completed==='number'&&Number.isFinite(value.completed)&&value.completed>=0&&value.completed<=value.total){largest=value.total;progress(Math.floor(value.completed/value.total*100));}
    if(value.status==='success'){success=true;progress(100);}
  };
  try {
    for(;;){const chunk=await reader.read();if(chunk.done)break;pending+=decoder.decode(chunk.value,{stream:true});
      if(pending.length>64000)throw new Error('LOCAL_DOWNLOAD_FAILED');
      const lines=pending.split('\n');pending=lines.pop()!;for(const item of lines)line(item);
    }
    pending+=decoder.decode();line(pending);if(!success)throw new Error('LOCAL_DOWNLOAD_FAILED');
  } finally { await reader.cancel().catch(()=>{});reader.releaseLock(); }
}

/** Windows venv launchers may own a second Python process; stop our entire worker tree. */
export function stopLocalProcess(child: ChildProcess) {
  if (child.exitCode !== null && child.exitCode !== undefined) return;
  if (process.platform === 'win32' && Number.isInteger(child.pid) && child.pid! > 0) {
    const killer=spawn('taskkill',['/PID',String(child.pid),'/T','/F'],{windowsHide:true,shell:false,stdio:'ignore'});
    killer.once('error',()=>child.kill());
  } else child.kill();
}

export function validateLocalRequest(raw: unknown): LocalAIRequest {
  if (!raw || typeof raw !== 'object') throw new Error('INVALID_REQUEST');
  const v = raw as LocalAIRequest;
  if (!['status','install','download','pull','cancel'].includes(v.action) || !whisperModels.includes(v.model)) throw new Error('INVALID_REQUEST');
  if(v.chatModel!==undefined&&v.chatModel!=='qwen3:4b')throw new Error('INVALID_REQUEST');
  return { action: v.action, model: v.model, ...(v.chatModel?{chatModel:v.chatModel}:{}) };
}

/** Owns an optional, isolated Python environment. Never executes renderer-supplied code or paths. */
export class LocalAI {
  private phase: LocalAIStatus['phase'] = 'idle';
  private error: string | null = null;
  private progressPercent: number | null = null;
  private job: AbortController | null = null;
  private worker: ChildProcessWithoutNullStreams | null = null;
  private workerModel = '';
  private active = false;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private disposed = false;
  readonly python: string;
  readonly script = fileURLToPath(new URL('./voice-bridge/bridge.py', import.meta.url)).replace('app.asar'+path.sep, 'app.asar.unpacked'+path.sep);
  constructor(readonly root: string, private fetcher: typeof fetch = fetch) {
    this.python = path.join(root, 'venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
  }
  async status(): Promise<LocalAIStatus> {
    let models: string[] = [], ollamaAvailable = false;
    try {
      const result = await boundedJson(await this.fetcher('http://127.0.0.1:11434/api/tags', { redirect:'error', signal: AbortSignal.timeout(2500) }), 256000) as { models?: {name?:unknown}[] };
      if (Array.isArray(result.models)) { ollamaAvailable = true; models = result.models.flatMap(m => typeof m.name === 'string' && /^[\w.:/-]{1,120}$/.test(m.name) && !m.name.includes('cloud') ? [m.name] : []).slice(0,100); }
    } catch { /* Optional local daemon can be absent; manual accounts still work. */ }
    return { phase:this.phase, error:this.error, progressPercent:this.progressPercent, voiceInstalled:existsSync(path.join(this.root,'installed.ready')),
      readyModels:whisperModels.filter(m=>existsSync(path.join(this.root,m+'.ready'))), models, ollamaAvailable };
  }
  async command(raw:unknown): Promise<LocalAIStatus> {
    const request = validateLocalRequest(raw);
    if (this.disposed) throw new Error('CANCELLED');
    if (request.action === 'cancel') this.job?.abort();
    else if (request.action !== 'status') {
      if (this.job || this.active) throw new Error('BUSY');
      this.stopWorker(); this.error = null;this.progressPercent=null;
      const controller = new AbortController(); this.job = controller;
      this.phase = request.action === 'install' ? 'installing' : request.action === 'pull' ? 'chatDownloading' : 'downloading';
      void this.setup(request,controller.signal).catch(e=>{this.error=controller.signal.aborted?'CANCELLED':e instanceof Error?e.message:'LOCAL_DOWNLOAD_FAILED';})
        .finally(()=>{this.job=null;this.phase='idle';});
    }
    return this.status();
  }
  private async run(executable:string,args:string[],signal:AbortSignal,minutes=15): Promise<void> {
    if (signal.aborted) throw new Error('CANCELLED');
    await new Promise<void>((resolve,reject)=>{
      const child = spawn(executable,args,{windowsHide:true,shell:false,stdio:'ignore',env:{...process.env,PYTHONUTF8:'1'}});
      const abort=()=>stopLocalProcess(child); signal.addEventListener('abort',abort,{once:true});
      const timer=setTimeout(()=>{stopLocalProcess(child);reject(new Error('TIMEOUT'));},minutes*60*1000);
      const clean=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);};
      child.once('error',()=>{clean();reject(new Error('LOCAL_PYTHON_MISSING'));});
      child.once('exit',code=>{clean();if(signal.aborted)reject(new Error('CANCELLED'));else if(code===0)resolve();else reject(new Error('LOCAL_DOWNLOAD_FAILED'));});
    });
  }
  private async setup(request:LocalAIRequest,signal:AbortSignal) {
    if(request.action==='pull') {
      try {
        await readOllamaDownload(await this.fetcher('http://127.0.0.1:11434/api/pull',{
          method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({model:request.chatModel??'qwen3:4b',stream:true}),signal:AbortSignal.any([signal,AbortSignal.timeout(2*60*60*1000)]),
        }),percent=>{this.progressPercent=percent;});
      }catch{throw new Error('LOCAL_DOWNLOAD_FAILED');}
      return;
    }
    await mkdir(this.root,{recursive:true});
    const { writeFile, rm } = await import('node:fs/promises');
    if(request.action==='install') {
      await rm(path.join(this.root,'installed.ready'),{force:true});
      if(!existsSync(this.python)) {
        // The official Python launcher selects a real runtime, avoiding Windows Store aliases.
        const venv=path.join(this.root,'venv');
        try { await this.run(process.platform==='win32'?'py':'python3',process.platform==='win32'?['-3','-m','venv',venv]:['-m','venv',venv],signal); }
        catch(error) { if(signal.aborted||process.platform!=='win32')throw error; await this.run('python',['-m','venv',venv],signal); }
      }
      await this.run(this.python,['-m','pip','install','--disable-pip-version-check','-r',path.join(path.dirname(this.script),'requirements.txt')],signal);
      await writeFile(path.join(this.root,'installed.ready'),'1');
    } else {
      if(!existsSync(this.python)) throw new Error('LOCAL_VOICE_MISSING');
      await rm(path.join(this.root,request.model+'.ready'),{force:true});
      await this.run(this.python,['-u',this.script,this.root,request.model,'--download'],signal,request.model==='large-v3-turbo'?120:15);
      if(!existsSync(path.join(this.root,request.model+'.ready')))throw new Error('LOCAL_DOWNLOAD_FAILED');
    }
  }
  /** Installs the isolated voice environment (if needed) and downloads one Whisper model, in the background. */
  prepare(model:WhisperModel): void {
    if (this.disposed) throw new Error('CANCELLED');
    if (this.job || this.active) throw new Error('BUSY');
    this.stopWorker(); this.error=null; this.progressPercent=null;
    const controller=new AbortController(); this.job=controller;
    void (async()=>{
      this.phase='installing'; await this.setup({action:'install',model},controller.signal); // pip is quick when everything is already installed
      if(!existsSync(path.join(this.root,model+'.ready'))){ this.phase='downloading'; await this.setup({action:'download',model},controller.signal); }
    })().catch(e=>{this.error=controller.signal.aborted?'CANCELLED':e instanceof Error?e.message:'LOCAL_DOWNLOAD_FAILED';})
      .finally(()=>{this.job=null;this.phase='idle';});
  }
  private stopWorker() { clearTimeout(this.idleTimer); if(this.worker)stopLocalProcess(this.worker); this.worker=null;this.workerModel=''; }
  async transcribe(audio:Uint8Array,language:string,model:WhisperModel,signal:AbortSignal,name=''):Promise<{text:string;language?:string}> {
    if(this.disposed||signal.aborted)throw new Error('CANCELLED');
    if(this.job||this.active)throw new Error('BUSY');
    if(!existsSync(this.python))throw new Error('LOCAL_VOICE_MISSING');
    if(!existsSync(path.join(this.root,model+'.ready')))throw new Error('LOCAL_MODEL_MISSING');
    this.active=true;clearTimeout(this.idleTimer);
    try {
      if(!this.worker||this.workerModel!==model) {
        this.stopWorker();
        const worker=spawn(this.python,['-u',this.script,this.root,model],{windowsHide:true,shell:false,env:{...process.env,PYTHONUTF8:'1',HF_HUB_OFFLINE:'1',HF_HUB_DISABLE_TELEMETRY:'1'}});
        this.worker=worker;this.workerModel=model;
        worker.stderr.resume(); // Never persist recognized speech, model logs, or audio.
        worker.stdin.on('error',()=>{}); // A process may exit between consecutive recordings.
        worker.on('error',()=>{if(this.worker===worker)this.worker=null;});
        worker.on('exit',()=>{if(this.worker===worker)this.worker=null;});
      }
      const worker=this.worker!;
      return await new Promise<{text:string;language?:string}>((resolve,reject)=>{
        let output='';
        const finish=(error?:string,text='',lang='')=>{cleanup();if(error){this.stopWorker();reject(new Error(error));}else resolve(lang?{text,language:lang}:{text});};
        const abort=()=>finish('CANCELLED');
        const timer=setTimeout(()=>finish('TIMEOUT'),180000);
        const data=(chunk:Buffer)=>{
          output+=chunk.toString('utf8'); if(output.length>32000){finish('INVALID_RESPONSE');return;}
          if(!output.includes('\n'))return;
          try { const result=JSON.parse(output.split('\n')[0]);
            if(['LOCAL_VOICE_MISSING','LOCAL_MODEL_MISSING','INVALID_RESPONSE'].includes(result.error))finish(result.error);
            else if(typeof result.text==='string'&&result.text.length<=4000)finish(undefined,result.text.trim(),typeof result.language==='string'&&/^[a-z]{2,3}$/.test(result.language)?result.language:'');
            else finish('INVALID_RESPONSE');
          }catch{finish('INVALID_RESPONSE');}
        };
        const error=()=>finish('LOCAL_VOICE_MISSING'); const exit=()=>finish('LOCAL_VOICE_FAILED');
        const cleanup=()=>{clearTimeout(timer);signal.removeEventListener('abort',abort);worker.stdout.off('data',data);worker.off('error',error);worker.off('exit',exit);worker.stdin.off('error',error);};
        signal.addEventListener('abort',abort,{once:true});worker.stdout.on('data',data);worker.once('error',error);worker.once('exit',exit);worker.stdin.once('error',error);
        worker.stdin.write(JSON.stringify({audio:Buffer.from(audio).toString('base64'),language,name})+'\n');
      });
    }finally{this.active=false;this.idleTimer=setTimeout(()=>this.stopWorker(),120000);this.idleTimer.unref();}
  }
  dispose(){this.disposed=true;this.job?.abort();this.stopWorker();}
}

// Optional recovery for a slow Ollama registry: verified official Qwen GGUF only.
import { createReadStream } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import path from 'node:path';
const filename=path.join(process.env.APPDATA,'TraderApp/local-ai/qwen-http/Qwen3-4B-Q4_K_M.gguf');
const hash=createHash('sha256');
for await(const bytes of createReadStream(filename))hash.update(bytes);
if(hash.digest('hex')!=='7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5')throw Error('Official model SHA-256 mismatch');
// Reuse the official Qwen3 chat/tool template already installed, without its weights.
let response=await fetch('http://127.0.0.1:11434/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'qwen3:4b-local'})});
if(!response.ok)response=await fetch('http://127.0.0.1:11434/api/show',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'qwen3:0.6b'})});
if(!response.ok)throw Error('Official Qwen3 template is unavailable');
const metadata=await response.json();
if(typeof metadata.template!=='string'||!metadata.template.includes('.Tools')||metadata.template.includes('"""'))throw Error('Unexpected Qwen3 template');
const modelfile=path.resolve('.artifacts/Qwen3-4B.Modelfile');
await writeFile(modelfile,`FROM "${filename.replaceAll('\\','/')}"\nTEMPLATE """${metadata.template}"""\nPARAMETER temperature 0.3\nPARAMETER top_p 0.95\nPARAMETER top_k 20\nPARAMETER repeat_penalty 1\nPARAMETER stop "<|im_start|>"\nPARAMETER stop "<|im_end|>"\n`);
await new Promise((resolve,reject)=>{
  const child=spawn(path.join(process.env.LOCALAPPDATA,'Programs/Ollama/ollama.exe'),['create','qwen3:4b-local','-f',modelfile],{windowsHide:true,shell:false,stdio:['ignore','ignore','pipe']});
  let tail='';child.stderr.on('data',b=>{tail=(tail+b.toString()).slice(-1500);});
  child.once('error',reject);child.once('exit',code=>code===0?resolve():reject(Error(`Ollama import failed: ${tail}`)));
});
console.log('Verified official Qwen3 4B GGUF imported as qwen3:4b-local.');

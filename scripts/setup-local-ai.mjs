// Optional one-time setup. Uses the same fixed paths and installer as the desktop UI.
import os from 'node:os';
import path from 'node:path';
import { LocalAI } from '../dist-electron/electron/local-ai.js';
const root = path.join(process.env.TRADERAPP_USER_DATA ?? path.join(process.env.APPDATA ?? path.join(os.homedir(),'.config'),'TraderApp'),'local-ai');
const engine = new LocalAI(root);
try {
  const actions=process.argv.includes('--chat-only')?['pull']:['install','download'];
  if(!process.argv.includes('--chat-only')&&(await engine.status()).ollamaAvailable)actions.push('pull');
  for (const action of actions) {
    console.log(action === 'install' ? 'Installing isolated local speech runtime…' : action==='pull'?'Downloading local Qwen3 4B model…':'Downloading multilingual small model…');
    let status = await engine.command({action,model:'small',chatModel:'qwen3:4b'});
    let lastProgress=-5;
    while(status.phase !== 'idle') {
      await new Promise(resolve=>setTimeout(resolve,3000));status=await engine.status();
      if(status.progressPercent!==null&&status.progressPercent>=lastProgress+5){lastProgress=status.progressPercent;console.log(`Model download: ${lastProgress}%`);}
    }
    if(status.error)throw new Error(status.error);
  }
  console.log('Local AI setup completed:',root);
  console.log('Choose an installed Ollama model and enable free mode in the assistant settings.');
} finally { engine.dispose(); }

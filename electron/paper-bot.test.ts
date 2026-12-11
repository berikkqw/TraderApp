import Database from 'better-sqlite3';
import {describe,it,expect,vi,afterEach} from 'vitest';
import {PaperBot} from './paper-bot';
import {initialPaperState} from '../src/domain/paperBot';
afterEach(()=>vi.unstubAllGlobals());
describe('paper bot persistence and network boundary',()=>{
 it('recovers a saved position and books its stop once while entries are paused',async()=>{
  const db=new Database(':memory:');const first=new PaperBot(db);first.dispose();
  const now=Math.floor(Date.now()/60000)*60,opened=now-120;
  const s=initialPaperState();s.position={id:'saved',symbol:'SOLUSDT',side:'buy',entry:100,stop:99,target:103,quantity:.08,margin:8/3,risk:.092,opened,checked:opened};
  db.prepare('UPDATE paper_bot_state SET payload=? WHERE id=1').run(JSON.stringify(s));
  vi.stubGlobal('fetch',vi.fn().mockResolvedValue({ok:true,json:async()=>[[opened*1000,'100','104','98','102','1',(opened+60)*1000-1]]}));
  const bot=new PaperBot(db);await bot.tick();expect(bot.snapshot().position).toBeNull();expect(bot.snapshot().history[0].reason).toBe('SL');expect(bot.snapshot().balance).toBeLessThan(20);
  await bot.tick();expect(bot.snapshot().history).toHaveLength(1);bot.dispose();
  const restored=new PaperBot(db);expect(restored.snapshot().history).toHaveLength(1);restored.dispose();db.close();
 });
 it('does not access network while disabled and persists 20 USDT',async()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const db=new Database(':memory:');const bot=new PaperBot(db);await bot.tick();expect(fetcher).not.toHaveBeenCalled();expect(bot.snapshot().balance).toBe(20);bot.dispose();const restored=new PaperBot(db);expect(restored.snapshot().enabled).toBe(false);restored.dispose();db.close();});
 it('rejects malformed IPC enable input',()=>{const db=new Database(':memory:');const bot=new PaperBot(db);expect(()=>bot.control('true')).toThrow('VALIDATION_ERROR');bot.dispose();db.close();});
 it('does not run with invalid license',async()=>{const fetcher=vi.fn();vi.stubGlobal('fetch',fetcher);const db=new Database(':memory:');const bot=new PaperBot(db,()=>false);bot.control(true);await bot.tick();expect(fetcher).not.toHaveBeenCalled();bot.dispose();db.close();});
 it('keeps balance unchanged on network failure and uses only public USD-M',async()=>{const fetcher=vi.fn().mockRejectedValue(new Error('offline'));vi.stubGlobal('fetch',fetcher);const db=new Database(':memory:');const bot=new PaperBot(db);bot.control(true);await new Promise(resolve=>setTimeout(resolve,0));expect(fetcher.mock.calls[0][0]).toBe('https://fapi.binance.com/fapi/v1/exchangeInfo');expect(bot.snapshot().balance).toBe(20);expect(bot.snapshot().status).toBe('offline');expect(bot.snapshot().position).toBeNull();bot.dispose();db.close();});
});

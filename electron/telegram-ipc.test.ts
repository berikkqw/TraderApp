import type { IpcMainInvokeEvent } from 'electron';
import type Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { openDatabase } from './db.js';
import { TelegramService } from './telegram.js';
import { registerTelegramIpc } from './ipc/telegram.js';
const {handlers,writeText}=vi.hoisted(()=>({handlers:new Map<string,(event:unknown,request?:unknown)=>unknown>(),writeText:vi.fn()}));
vi.mock('electron',()=>({ipcMain:{handle:(name:string,handler:(event:unknown,request?:unknown)=>unknown)=>handlers.set(name,handler)},clipboard:{writeText}}));
let db:Database.Database,service:TelegramService;
const sender={} as IpcMainInvokeEvent;
beforeEach(()=>{
  db=openDatabase(':memory:');handlers.clear();writeText.mockReset();
  service=new TelegramService(db,{available:()=>true,encrypt:v=>Buffer.from(v),decrypt:v=>v.toString()},vi.fn(),Date.now);
  registerTelegramIpc(service,event=>event===sender);
});
afterEach(()=>{service.dispose();db.close();});
it('rejects untrusted senders for every Telegram and clipboard channel',()=>{
  for(const handler of handlers.values())expect(()=>handler({})).toThrow('Untrusted IPC sender');
  expect(writeText).not.toHaveBeenCalled();
});
it('only writes valid positive prices, with no label or scientific notation',()=>{
  const invoke=handlers.get('clipboard:price')!;
  for(const value of ['110',null,{},0,-1,Infinity,NaN])expect(invoke(sender,value)).toBe(false);
  expect(writeText).not.toHaveBeenCalled();
  expect(invoke(sender,1.2e-7)).toBe(true);expect(writeText).toHaveBeenCalledWith('0.00000012');
});
it('sanitizes invalid configuration errors and returns no stored token',async()=>{
  expect(await handlers.get('telegram:configure')!(sender,{token:'secret'})).toEqual({ok:false,error:'VALIDATION_ERROR'});
  const status=await handlers.get('telegram:status')!(sender);
  expect(status).toMatchObject({ok:true,value:{enabled:false,hasToken:false}});
  expect(JSON.stringify(status)).not.toContain('encrypted_token');
});

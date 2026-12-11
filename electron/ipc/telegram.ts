import { clipboard, type IpcMainInvokeEvent } from 'electron';
import { TelegramService, telegramError } from '../telegram.js';
import type { TelegramResult } from '../../shared/telegram.js';
import { priceText } from '../../shared/priceText.js';
import { handleIpc } from './handle.js';
async function result<T>(fn:()=>T|Promise<T>):Promise<TelegramResult<T>> {
  try{return {ok:true,value:await fn()};}catch(e){return {ok:false,error:telegramError(e)};}
}
export function registerTelegramIpc(service:TelegramService, trusted:(event:IpcMainInvokeEvent)=>boolean) {
  handleIpc('telegram:status',trusted,()=>result(()=>service.status()));
  handleIpc('telegram:configure',trusted,request=>result(()=>service.configure(request)));
  handleIpc('telegram:disable',trusted,()=>result(()=>service.disable()));
  handleIpc('telegram:forget',trusted,()=>result(()=>service.disable(true)));
  handleIpc('clipboard:price',trusted,value=>{
    if(typeof value!=='number'||!Number.isFinite(value)||value<=0)return false;
    try{clipboard.writeText(priceText(value));return true;}catch{return false;}
  });
}

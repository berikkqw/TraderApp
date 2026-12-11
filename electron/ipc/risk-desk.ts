import type { IpcMainInvokeEvent } from 'electron';
import type { RiskResult } from '../../shared/riskDesk.js';
import { RiskDesk } from '../risk-desk.js';
import { handleIpc } from './handle.js';
const codes=['INVALID_REQUEST','REVIEW_REQUIRED','SIGNAL_MISMATCH','ALREADY_LINKED','CURRENCY_OR_SYMBOL','INCOMPLETE_TRADE','FUNDING_MISMATCH'];
function result<T>(fn:()=>T):RiskResult<T>{try{return {ok:true,value:fn()};}catch(e){const code=e instanceof Error?e.message:'';return {ok:false,error:codes.includes(code)?code:'FAILED'};}}
export function registerRiskDeskIpc(service:RiskDesk,trusted:(e:IpcMainInvokeEvent)=>boolean){
  handleIpc('risk:snapshot',trusted,()=>result(()=>service.snapshot()));
  handleIpc('risk:gate',trusted,()=>result(()=>service.gate()));
  handleIpc('risk:configure',trusted,r=>result(()=>service.configure(r)));
  handleIpc('risk:observe',trusted,r=>result(()=>service.observe(r)));
  handleIpc('risk:choices',trusted,r=>result(()=>service.choices(r)));
  handleIpc('risk:link',trusted,r=>result(()=>service.link(r)));
  handleIpc('risk:unlink',trusted,r=>result(()=>service.unlink(r)));
}

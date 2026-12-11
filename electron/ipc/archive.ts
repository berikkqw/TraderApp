import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { ArchiveError, ArchiveExportResult, ArchiveResult } from '../../shared/archive.js';
import { deleteArchiveTrade, exportArchiveCsv, getArchiveTrade, getSessionSettings, listArchive, setSessionSettings, tagTradeMistakes, updateArchiveExecution } from '../archive.js';
import { createMistake, deleteMistake, listMistakes, updateMistake } from '../mistakes.js';
import { handleIpc } from './handle.js';

async function result<T>(operation:()=>T|Promise<T>):Promise<ArchiveResult<T>> {
  try { return {ok:true,value:await operation()}; }
  catch(error) {
    const code=error instanceof Error?error.message:'';
    const known=['PROP_HISTORY_LOCKED','VALIDATION_ERROR','TRADE_NOT_FOUND','TRADE_CONFLICT','BROKER_READ_ONLY','INVALID_STATE','MISTAKE_NOT_FOUND','MISTAKE_CONFLICT','MISTAKE_RETIRED','DUPLICATE_MISTAKE','STATS_OVERFLOW','EXPORT_TOO_LARGE','EXPORT_FAILED'];
    return {ok:false,error:known.includes(code)?code as ArchiveError:'ARCHIVE_FAILED'};
  }
}
export function registerArchiveIpc(db:Database.Database,trusted:(event:IpcMainInvokeEvent)=>boolean,saveExport:(csv:string,count:number)=>Promise<ArchiveExportResult>):void {
  handleIpc('archive:list',trusted,request=>result(()=>listArchive(db,request)));
  handleIpc('archive:get',trusted,request=>result(()=>getArchiveTrade(db,request)));
  handleIpc('archive:update-execution',trusted,request=>result(()=>updateArchiveExecution(db,request)));
  handleIpc('archive:delete',trusted,request=>result(()=>deleteArchiveTrade(db,request)));
  handleIpc('archive:tag',trusted,request=>result(()=>tagTradeMistakes(db,request)));
  handleIpc('archive:export',trusted,request=>result(async()=>{
    const snapshot=exportArchiveCsv(db,request);
    return saveExport(snapshot.csv,snapshot.count);
  }));
  handleIpc('archive:get-sessions',trusted,request=>result(()=>{if(request!==undefined)throw new Error('VALIDATION_ERROR');return getSessionSettings(db);}));
  handleIpc('archive:set-sessions',trusted,request=>result(()=>setSessionSettings(db,request)));
  handleIpc('mistakes:list',trusted,request=>result(()=>{if(request!==undefined)throw new Error('VALIDATION_ERROR');return listMistakes(db);}));
  handleIpc('mistakes:create',trusted,request=>result(()=>createMistake(db,request)));
  handleIpc('mistakes:update',trusted,request=>result(()=>updateMistake(db,request)));
  handleIpc('mistakes:delete',trusted,request=>result(()=>deleteMistake(db,request)));
}

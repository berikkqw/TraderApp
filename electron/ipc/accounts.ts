import { createProp, getProp, updateProp, payoutProp, accountSignals } from '../prop-accounts.js';
import type { PropResult } from '../../shared/propAccounts.js';
import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import {
  listAccounts, getAccount, createAccount, updateAccount, deleteAccount,
  createTransaction, updateTransaction, deleteTransaction,
} from '../accounts.js';
import { handleIpc } from './handle.js';

export function registerAccountsIpc(db: Database.Database, isTrustedSender: (event: IpcMainInvokeEvent) => boolean): void {
  function result<T>(fn:()=>T):PropResult<T> { try { return {ok:true,value:fn()}; } catch(e) { const code=e instanceof Error?e.message:'';return {ok:false,error:['VALIDATION_ERROR','PROP_CONFLICT','PROP_PAYOUT_BLOCKED'].includes(code)?code:'PROP_FAILED'}; } }
  handleIpc('prop:create',isTrustedSender,r=>result(()=>createProp(db,r)));
  handleIpc('prop:get',isTrustedSender,r=>result(()=>getProp(db,r)));
  handleIpc('prop:update',isTrustedSender,r=>result(()=>updateProp(db,r)));
  handleIpc('prop:payout',isTrustedSender,r=>result(()=>payoutProp(db,r)));
  handleIpc('prop:signals',isTrustedSender,r=>result(()=>accountSignals(db,r)));
  handleIpc('accounts:list', isTrustedSender, request => {
    if (request !== undefined) throw new Error('VALIDATION_ERROR');
    return listAccounts(db);
  });
  handleIpc('accounts:get', isTrustedSender, request => getAccount(db, request));
  handleIpc('accounts:create', isTrustedSender, request => createAccount(db, request));
  handleIpc('accounts:update', isTrustedSender, request => updateAccount(db, request));
  handleIpc('accounts:delete', isTrustedSender, request => deleteAccount(db, request));
  handleIpc('transactions:create', isTrustedSender, request => createTransaction(db, request));
  handleIpc('transactions:update', isTrustedSender, request => updateTransaction(db, request));
  handleIpc('transactions:delete', isTrustedSender, request => deleteTransaction(db, request));
}

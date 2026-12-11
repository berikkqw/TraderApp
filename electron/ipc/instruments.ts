import type Database from 'better-sqlite3';
import type { IpcMainInvokeEvent } from 'electron';
import type { InstrumentError } from '../../shared/instruments.js';
import { listInstruments, updateInstrumentSpecs } from '../instruments.js';
import { handleIpc } from './handle.js';

export function registerInstrumentsIpc(db: Database.Database, isTrustedSender: (event: IpcMainInvokeEvent) => boolean): void {
  handleIpc('instruments:list', isTrustedSender, request => listInstruments(db, request));
  handleIpc('instruments:update', isTrustedSender, request => {
    try { return { ok: true, value: updateInstrumentSpecs(db, request) }; }
    catch (error) {
      const code = error instanceof Error ? error.message : '';
      const expected: readonly string[] = ['VALIDATION_ERROR', 'INSTRUMENT_NOT_FOUND', 'INSTRUMENT_CONFLICT'];
      return { ok: false, error: expected.includes(code) ? code as InstrumentError : 'INSTRUMENT_SAVE_FAILED' };
    }
  });
}

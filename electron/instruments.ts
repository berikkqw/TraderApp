import type Database from 'better-sqlite3';
import { currencies } from '../shared/accounts.js';
import type { Instrument, InstrumentSpecUpdate } from '../shared/instruments.js';

const fields = ['id', 'expectedUpdatedAt', 'contractSize', 'pipSize', 'pipValue', 'pipValueCurrency', 'minLot', 'lotStep'];
const columns = `id, symbol, display_name AS displayName, asset_class AS assetClass,
  contract_size AS contractSize, pip_size AS pipSize, pip_value AS pipValue,
  quote_currency AS quoteCurrency, pip_value_currency AS pipValueCurrency,
  broker, broker_symbol AS brokerSymbol, specification_status AS specificationStatus,
  source_url AS sourceUrl, specification_note AS specificationNote,
  min_lot AS minLot, lot_step AS lotStep, created_at AS createdAt, updated_at AS updatedAt`;
const overrideNotice = 'User-confirmed specification override; not independently broker-verified. Original source note (historical):\n';

function boundedPositive(value: unknown, minimum: number, maximum: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < minimum || value > maximum) throw new Error('VALIDATION_ERROR');
  return value;
}

function parseUpdate(request: unknown): InstrumentSpecUpdate {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw new Error('VALIDATION_ERROR');
  const row = request as Record<string, unknown>;
  if (Object.keys(row).length !== fields.length || fields.some(field => !Object.hasOwn(row, field))) throw new Error('VALIDATION_ERROR');
  if (typeof row.id !== 'string' || row.id.length < 1 || row.id.length > 100 || row.id !== row.id.trim() || /[\0\r\n]/.test(row.id)) throw new Error('VALIDATION_ERROR');
  if (typeof row.expectedUpdatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(row.expectedUpdatedAt)
    || !Number.isFinite(Date.parse(row.expectedUpdatedAt)) || new Date(row.expectedUpdatedAt).toISOString() !== row.expectedUpdatedAt) throw new Error('VALIDATION_ERROR');
  if (typeof row.pipValueCurrency !== 'string' || !(currencies as readonly string[]).includes(row.pipValueCurrency)) throw new Error('VALIDATION_ERROR');
  return {
    id: row.id, expectedUpdatedAt: row.expectedUpdatedAt,
    contractSize: boundedPositive(row.contractSize, 1e-12, 1e12),
    pipSize: boundedPositive(row.pipSize, 1e-12, 1e6),
    pipValue: boundedPositive(row.pipValue, 1e-12, 1e12),
    pipValueCurrency: row.pipValueCurrency as InstrumentSpecUpdate['pipValueCurrency'],
    minLot: boundedPositive(row.minLot, 1e-8, 1e6),
    lotStep: boundedPositive(row.lotStep, 1e-8, 1e6),
  };
}

function readInstrument(db: Database.Database, id: string): Instrument {
  const row = db.prepare(`SELECT ${columns} FROM instruments WHERE id = ?`).get(id) as Instrument | undefined;
  if (!row) throw new Error('INSTRUMENT_NOT_FOUND');
  return row;
}

export function listInstruments(db: Database.Database, request: unknown = undefined): Instrument[] {
  if (request !== undefined) throw new Error('VALIDATION_ERROR');
  return db.prepare(`SELECT ${columns} FROM instruments ORDER BY symbol`).all() as Instrument[];
}

/** Saves a full user-confirmed specification while retaining seed provenance. */
export function updateInstrumentSpecs(db: Database.Database, request: unknown): Instrument {
  const input = parseUpdate(request);
  return db.transaction(() => {
    const current = readInstrument(db, input.id);
    if (current.updatedAt !== input.expectedUpdatedAt) throw new Error('INSTRUMENT_CONFLICT');
    // Even two saves in the same clock millisecond receive different revisions.
    const updatedAt = new Date(Math.max(Date.now(), Date.parse(current.updatedAt) + 1)).toISOString();
    const specificationNote = current.specificationNote.startsWith(overrideNotice)
      ? current.specificationNote : overrideNotice + current.specificationNote;
    const changed = db.prepare(`UPDATE instruments SET contract_size = @contractSize,
      pip_size = @pipSize, pip_value = @pipValue, pip_value_currency = @pipValueCurrency,
      min_lot = @minLot, lot_step = @lotStep, specification_status = 'verified',
      specification_note = @specificationNote, updated_at = @updatedAt
      WHERE id = @id AND updated_at = @expectedUpdatedAt`).run({ ...input, specificationNote, updatedAt });
    if (changed.changes !== 1) throw new Error('INSTRUMENT_CONFLICT');
    return readInstrument(db, input.id);
  })();
}

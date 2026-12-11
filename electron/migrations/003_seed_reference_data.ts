import type Database from 'better-sqlite3';
import type { Migration } from './index.js';

const forexSource = 'https://www.xm.com/help-center/trading-accounts/are-all-instruments-swap-free-for-ultra-low-account-holders';
const goldSource = 'https://cloud.xm-cdn.com/static/pdf/System-PDFs/XM-Risk-Disclosure-for-Financial-Instruments.pdf';
const indexSource = 'https://www.xm.com/equity-indices';
const cryptoSource = 'https://www.xm.com/cryptocurrencies';

// Immutable seed snapshot. These records are not live broker specifications.
// FX values use XM's documented Standard lot convention; the user's exact
// account/server is unconfirmed. Never silently equate BTCUSDT with BTCUSD.
export const migration = {
  version: 3,
  up(db: Database.Database) {
    const at = '2026-10-13T00:00:00.000Z';
    const mistake = db.prepare(`INSERT INTO mistakes
      (id, code, name_ru, name_kk, is_default, created_at, updated_at)
      VALUES (?, ?, ?, ?, 1, ?, ?)`);
    for (const [code, ru, kk] of [
      ['moved_sl', 'Перенос стоп-лосса', 'Стоп-лоссты жылжыту'],
      ['entered_early', 'Преждевременный вход', 'Мәмілеге ерте кіру'],
      ['revenge_trade', 'Попытка отыграться', 'Шығынды қайтару үшін сауда жасау'],
      ['ignored_plan', 'Игнорирование плана', 'Жоспарды елемеу'],
      ['oversized_lot', 'Завышенный лот', 'Шамадан тыс үлкен лот'],
      ['fomo', 'Страх упустить возможность (FOMO)', 'Мүмкіндікті жіберіп алу қорқынышы (FOMO)'],
    ]) mistake.run(`mistake:${code}`, code, ru, kk, at, at);

    const instrument = db.prepare(`INSERT INTO instruments
      (id, symbol, display_name, asset_class, contract_size, pip_size, pip_value,
       quote_currency, pip_value_currency, broker, broker_symbol, specification_status,
       source_url, specification_note, min_lot, lot_step, created_at, updated_at)
      VALUES (@id, @symbol, @name, @asset, @contract, @pip, @value,
        @quote, @quote, 'XM (MT5; Kazakhstan user)', @brokerSymbol, @status,
        @source, @note, @minLot, @lotStep, @at, @at)`);

    const standardNote = 'XM published Standard forex lot = 100000 base units. Pip value = contract size × conventional forex pip size, in quote currency per lot. Standard-account reference; confirm the exact MT5 server/account type before position sizing. Micro accounts differ.';
    for (const row of [
      { symbol: 'EURUSD', name: 'Euro / US Dollar', asset: 'forex', contract: 100000, pip: 0.0001, value: 10, quote: 'USD', brokerSymbol: 'EURUSD', status: 'reference', source: forexSource, note: standardNote, minLot: 0.01, lotStep: 0.01 },
      { symbol: 'GBPUSD', name: 'Pound Sterling / US Dollar', asset: 'forex', contract: 100000, pip: 0.0001, value: 10, quote: 'USD', brokerSymbol: 'GBPUSD', status: 'reference', source: forexSource, note: standardNote, minLot: 0.01, lotStep: 0.01 },
      { symbol: 'USDJPY', name: 'US Dollar / Japanese Yen', asset: 'forex', contract: 100000, pip: 0.01, value: 1000, quote: 'JPY', brokerSymbol: 'USDJPY', status: 'reference', source: forexSource, note: `${standardNote} JPY pip value is not a fixed USD amount; currency conversion needs the prevailing rate.`, minLot: 0.01, lotStep: 0.01 },
      { symbol: 'XAUUSD', name: 'Gold / US Dollar', asset: 'metal', contract: null, pip: null, value: null, quote: 'USD', brokerSymbol: 'GOLD', status: 'unavailable', source: goldSource, note: 'XM publishes illustrative 100-ounce Standard GOLD contracts, but the user MT5 server/account specification and pip convention are unconfirmed. Numeric fields intentionally pending; obtain MT5 Symbol Specification.', minLot: null, lotStep: null },
      { symbol: 'US30', name: 'US Wall Street 30', asset: 'index', contract: null, pip: null, value: null, quote: 'USD', brokerSymbol: 'US30Cash', status: 'unavailable', source: indexSource, note: 'Cash-index alias only; contract size and price-step value require the user XM MT5 Symbol Specification. Do not substitute futures or other broker specifications.', minLot: null, lotStep: null },
      { symbol: 'NAS100', name: 'US Nasdaq 100', asset: 'index', contract: null, pip: null, value: null, quote: 'USD', brokerSymbol: 'US100Cash', status: 'unavailable', source: indexSource, note: 'Cash-index alias only; contract size and price-step value require the user XM MT5 Symbol Specification. Do not substitute futures or other broker specifications.', minLot: null, lotStep: null },
      { symbol: 'BTCUSDT', name: 'Bitcoin / Tether', asset: 'crypto', contract: null, pip: null, value: null, quote: 'USDT', brokerSymbol: null, status: 'unavailable', source: cryptoSource, note: 'Requested symbol retained. XM public crypto instruments list BTCUSD (USD quote), not BTCUSDT. No XM mapping or numeric specification is asserted; USD and USDT must not be treated as interchangeable.', minLot: null, lotStep: null },
    ]) instrument.run({ ...row, id: `instrument:${row.symbol}`, at });
  },
} satisfies Migration;

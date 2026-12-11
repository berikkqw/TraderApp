import type { Migration } from './index.js';

export const TREND_STRATEGY_ID = 'strategy:template:trend';

/** Adds the Trend Pullback analyzer and its read-only template strategy. */
export const migration: Migration = { version: 26, up(db) {
  db.exec(`CREATE TABLE strategy_analysis_next (
    strategy_id TEXT PRIMARY KEY REFERENCES strategies(id) ON DELETE CASCADE,
    analyzer_id TEXT CHECK(analyzer_id IS NULL OR analyzer_id IN ('snr','smc','ict','ict2','trend')),
    revision INTEGER NOT NULL DEFAULT 1 CHECK(typeof(revision)='integer' AND revision>0),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO strategy_analysis_next SELECT * FROM strategy_analysis;
    DROP TABLE strategy_analysis;
    ALTER TABLE strategy_analysis_next RENAME TO strategy_analysis;`);
  const name = 'Trend Pullback — EMA 20/50/200';
  const description = {
    ru: 'Тренд + откат для Forex и золота (M15/H1). Тренд: EMA 50 выше EMA 200 и растёт (для продаж — наоборот), цена по нужную сторону EMA 200. Откат: за последние 6 свечей цена коснулась EMA 20 и не закрывалась за EMA 50 дальше 0,5 ATR. Вход: поглощение или закрытие за максимумом/минимумом трёх предыдущих свечей, закрытие снова за EMA 20. SL за экстремумом отката + 0,5 ATR (риск 0,5–3 ATR), TP = 2R. Фильтры: только сессии Лондона и Нью-Йорка, ATR в пределах 0,5–2,5 от среднего за 100 свечей, блокировка ±30 минут вокруг важных новостей из календаря, не более 2 сигналов в день. Спред и комиссии учитывайте в калькуляторе. Прибыль не гарантируется.',
    kk: 'Forex пен алтынға арналған тренд + кері қайту (M15/H1). Тренд: EMA 50 EMA 200-ден жоғары және өсіп келеді (сатуда керісінше), баға EMA 200-дің тиісті жағында. Кері қайту: соңғы 6 шамда баға EMA 20-ға тиді және EMA 50-ден 0,5 ATR-ден әрі жабылмады. Кіру: жұтатын шам немесе алдыңғы үш шамның максимумынан/минимумынан әрі жабылу, баға қайтадан EMA 20-дан әрі жабылады. SL кері қайту экстремумынан + 0,5 ATR (тәуекел 0,5–3 ATR), TP = 2R. Сүзгілер: тек Лондон және Нью-Йорк сессиялары, ATR 100 шамның орташасынан 0,5–2,5 есе аралығында, күнтізбедегі маңызды жаңалықтың ±30 минутында кіру жоқ, күніне ең көбі 2 сигнал. Спред пен комиссияны калькуляторда ескеріңіз. Пайдаға кепілдік жоқ.',
    en: 'Trend + pullback for Forex and gold (M15/H1). Trend: EMA 50 above a rising EMA 200 path (reverse for sells) with price on the same side of EMA 200. Pullback: within the last 6 candles price touched EMA 20 without closing beyond EMA 50 by more than 0.5 ATR. Entry: an engulfing candle or a close beyond the prior three highs/lows that closes back beyond EMA 20. Stop beyond the pullback extreme + 0.5 ATR (risk 0.5–3 ATR), target 2R. Filters: London and New York sessions only, ATR between 0.5× and 2.5× its 100-candle average, no entries ±30 minutes around high-impact calendar news, at most 2 signals per day. Account for spread and fees in the calculator. Profit is not guaranteed.',
  };
  const at = '2026-12-03T00:00:00.000Z';
  db.prepare(`INSERT INTO strategies(id,name,description,created_at,updated_at,markets_json,timeframes_json,is_template,template_key,translations_json)
    VALUES(?,?,?,?,?,?,?,1,'trend',?)`).run(TREND_STRATEGY_ID, name, description.ru, at, at,
    JSON.stringify(['EURUSD', 'GBPUSD', 'USDJPY', 'XAUUSD']), JSON.stringify(['M15', 'H1']),
    JSON.stringify(Object.fromEntries(Object.entries(description).map(([lang, text]) => [lang, { name, description: text }]))));
  const rules = [
    ['htfBias', 'EMA 50 выше EMA 200 и растёт (покупки) или ниже и падает (продажи); цена по ту же сторону EMA 200.', 'EMA 50 EMA 200-ден жоғары және өсуде (сатып алу) не төмен және түсуде (сату); баға EMA 200-дің сол жағында.', 'EMA 50 is above a rising path for buys (below and falling for sells); price is on the same side of EMA 200.'],
    ['structure', 'Откат дошёл до EMA 20 за последние 6 свечей и не закрылся за EMA 50 дальше 0,5 ATR.', 'Кері қайту соңғы 6 шамда EMA 20-ға жетті және EMA 50-ден 0,5 ATR-ден әрі жабылмады.', 'The pullback reached EMA 20 within 6 candles without closing beyond EMA 50 by more than 0.5 ATR.'],
    ['liquidity', 'Стоп за экстремумом отката, где стоит ликвидность; до цели 2R нет ближайшего противоположного экстремума H1.', 'Стоп өтімділік тұрған кері қайту экстремумынан тыс; 2R мақсатқа дейін H1-дің жақын қарсы экстремумы жоқ.', 'The stop sits beyond the pullback extreme where liquidity rests; no nearby opposing H1 extreme blocks the 2R target.'],
    ['entryTrigger', 'Свеча входа — поглощение или закрытие за экстремумом трёх предыдущих свечей, снова за EMA 20.', 'Кіру шамы — жұтатын шам немесе алдыңғы үш шам экстремумынан әрі жабылу, қайтадан EMA 20-дан әрі.', 'The entry candle engulfs or closes beyond the prior three candles and back beyond EMA 20.'],
    ['risk', 'SL за экстремумом отката + 0,5 ATR; TP не меньше 2R после спреда и комиссии; риск на сделку не больше плана.', 'SL кері қайту экстремумынан + 0,5 ATR; спред пен комиссиядан кейін TP кемінде 2R; бір мәміле тәуекелі жоспардан аспайды.', 'Stop beyond the pullback extreme + 0.5 ATR; target at least 2R after spread and fees; risk within plan.'],
    ['risk', 'ATR не слишком мал и не слишком велик (0,5–2,5 от среднего); спред не больше 10% стопа.', 'ATR тым аз да, тым көп те емес (орташадан 0,5–2,5 есе); спред стоптың 10%-ынан аспайды.', 'ATR is neither too low nor too high (0.5–2.5× average); spread is at most 10% of the stop.'],
    ['session', 'Время — сессия Лондона или Нью-Йорка; в ±30 минут от важных новостей входа нет.', 'Уақыт — Лондон не Нью-Йорк сессиясы; маңызды жаңалықтың ±30 минутында кіру жоқ.', 'Time is inside the London or New York session; no entries ±30 minutes around high-impact news.'],
    ['session', 'Не более 2 сигналов в день по инструменту; после двух убытков подряд — стоп на день.', 'Бір құрал бойынша күніне ең көбі 2 сигнал; қатарынан екі шығыннан кейін сол күні тоқтау.', 'At most 2 signals per instrument per day; stop for the day after two consecutive losses.'],
  ];
  const put = db.prepare(`INSERT INTO strategy_rules(id,strategy_id,text,sort_order,is_required,created_at,updated_at,group_key,translations_json) VALUES(?,?,?,?,1,?,?,?,?)`);
  rules.forEach(([group, ru, kk, en], i) => put.run(`${TREND_STRATEGY_ID}:rule:${i + 1}`, TREND_STRATEGY_ID, ru, i, at, at, group, JSON.stringify({ ru, kk, en })));
  db.prepare('INSERT INTO strategy_analysis(strategy_id,analyzer_id) VALUES(?,?)').run(TREND_STRATEGY_ID, 'trend');
} };

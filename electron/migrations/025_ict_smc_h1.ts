import type { Migration } from './index.js';
import { H1_M5_STRATEGY_ID as id, H1_M5_NAME as name } from '../../shared/strategyPresets.js';

export const migration: Migration = {version:25,up(db){
  const description = {
    kk:'ICT + SMC H1 → M5. H1 жабылған шамдары бағытты және белсенді OB/FVG/IFVG зонасын анықтайды. M5: зонаға келу → расталған экстремумнан өтіп кері жабылу → кейінгі шамда қарсы құрылымнан әрі жабылу. Үш кезең бөлек шамда өтеді. SL — sweep экстремумы, TP — 2R (шығындарсыз). Бапталған сессия міндетті. Күту 24 M5 шамы (2 сағат), кіру бағдары 3 M5 шамы (15 минут). ICT пен SMC ортақ қозғалтқыш қолданады. Нақты комиссия, сырғу және funding калькуляторда тексеріледі; шығындар сигналды автоматты бөгемейді. Пайдаға кепіл емес.',
    ru:'ICT + SMC H1 → M5. Закрытые свечи H1 задают направление и активную зону OB/FVG/IFVG. M5: касание зоны → вынос подтвержденного экстремума с возвратом → закрытие за противоположной структурой на более поздней свече. Три этапа на разных свечах. SL — экстремум sweep, TP — 2R до расходов. Требуется настроенная сессия. Ожидание 24 свечи M5 (2 часа), ориентир входа 3 свечи M5 (15 минут). ICT и SMC используют общий движок. Комиссии, проскальзывание и funding проверяются в калькуляторе; расходы не блокируют сигнал автоматически. Прибыль не гарантирована.',
    en:'ICT + SMC H1 → M5. Closed H1 candles determine direction and an active OB/FVG/IFVG zone. M5: zone touch → sweep and reclaim of a confirmed pivot → a later close beyond opposite structure. Three stages on distinct candles. SL is the sweep extreme; TP is 2R before costs. A configured session is required. Wait up to 24 M5 bars (2 hours); entry reference lasts 3 M5 bars (15 minutes). ICT and SMC share one detector. Check fees, slippage and funding in the calculator; costs do not automatically block alerts. Profit is not guaranteed.',
  };
  const at='2026-10-24T00:00:00.000Z';
  db.prepare(`INSERT INTO strategies(id,name,description,created_at,updated_at,markets_json,timeframes_json,is_template,template_key,translations_json)
    VALUES(?,?,?,?,?,?,?,1,'ict-smc-h1',?)`).run(id,name,description.ru,at,at,JSON.stringify(['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','EURUSD','GBPUSD','XAUUSD']),JSON.stringify(['H1','M5']),JSON.stringify(Object.fromEntries(Object.entries(description).map(([lang,description])=>[lang,{name,description}]))));
  const rules=[
    ['htfBias','Направление закрытой структуры H1 известно; нейтральное состояние исключает вход.','H1 жабылған құрылым бағыты белгілі; бейтарап кезде кіру жоқ.','Closed H1 structure has a direction; neutral bias blocks entry.'],
    ['entryTrigger','Активная зона H1 OB/FVG/IFVG совпадает с направлением H1.','Белсенді H1 OB/FVG/IFVG зонасы H1 бағытымен сәйкес.','Active H1 OB/FVG/IFVG zone agrees with H1 direction.'],
    ['entryTrigger','M5 коснулась зоны после её подтверждения на H1.','M5 H1-де расталған зонаға кейін келді.','M5 touches the zone after it becomes known on H1.'],
    ['liquidity','Следующая M5 сняла ранее подтвержденную ликвидность и закрылась обратно.','Кейінгі M5 бұрын расталған өтімділікті алып, кері жабылды.','A later M5 sweeps previously confirmed liquidity and reclaims it.'],
    ['structure','Еще более поздняя M5 закрылась за противоположной структурой; направление H1 сохранилось.','Одан кейінгі M5 қарсы құрылымнан әрі жабылды; H1 бағыты сақталды.','A later M5 closes beyond opposite structure while H1 direction remains aligned.'],
    ['risk','SL за sweep; проверьте чистый R:R, комиссии, риск и минимальный объем.','SL sweep шегінде; таза R:R, комиссия, тәуекел және ең аз көлемді тексеріңіз.','Use the sweep stop; check net R:R, costs, risk and minimum quantity.'],
    ['session','Свечи свежие; время входит в настроенную сессию.','Шамдар жаңа; уақыт бапталған сессияға сәйкес.','Candles are fresh and time is inside a configured session.'],
  ];
  const put=db.prepare(`INSERT INTO strategy_rules(id,strategy_id,text,sort_order,is_required,created_at,updated_at,group_key,translations_json) VALUES(?,?,?,?,1,?,?,?,?)`);
  rules.forEach(([group,ru,kk,en],i)=>put.run(`${id}:rule:${i+1}`,id,ru,i,at,at,group,JSON.stringify({ru,kk,en})));
  db.prepare('INSERT INTO strategy_analysis(strategy_id,analyzer_id) VALUES(?,?)').run(id,'ict');
}};

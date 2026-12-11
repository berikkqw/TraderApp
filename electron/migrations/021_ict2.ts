import type { Migration } from './index.js';

export const migration:Migration={version:21,up(db){
  db.exec(`CREATE TABLE strategy_analysis_next (
    strategy_id TEXT PRIMARY KEY REFERENCES strategies(id) ON DELETE CASCADE,
    analyzer_id TEXT CHECK(analyzer_id IS NULL OR analyzer_id IN ('snr','smc','ict','ict2')),
    revision INTEGER NOT NULL DEFAULT 1 CHECK(typeof(revision)='integer' AND revision>0),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP);
    INSERT INTO strategy_analysis_next SELECT * FROM strategy_analysis;
    DROP TABLE strategy_analysis;
    ALTER TABLE strategy_analysis_next RENAME TO strategy_analysis;`);
  const description={
    ru:'ICT 2: M5/M15/H1/H4. Power of Three: накопление → снятие ликвидности → импульс → возврат в OB/IFVG. Накопление: 8 свечей с диапазоном не более трёх средних диапазонов свечи. Манипуляция: прокол одной границы и закрытие внутри. Распределение: более поздняя свеча закрывается за противоположной границей с телом не меньше среднего диапазона 8 предыдущих свечей. Вход: ещё более поздний возврат и закрытие за OB/IFVG по направлению. IFVG: закрытие через дальнюю границу ранее созданного FVG. Killzone берётся из настроек сессий. Это формализованная модель, не доказательство действий китов и не гарантия прибыли. Каждый выбранный таймфрейм анализируется отдельно; подтверждение на младшем таймфрейме — отдельный поток 3/3.',
    kk:'ICT 2: M5/M15/H1/H4. Power of Three: жинақталу → өтімділікті алу → импульс → OB/IFVG-ге қайту. Жинақталу: 8 шам диапазоны орташа шам диапазонынан үш еседен аспайды. Манипуляция: бір шекараны тесіп, ішінде жабылу. Таралу: кейінгі шам қарсы шекарадан тыс жабылады, денесі алдыңғы 8 шамның орташа диапазонынан кем емес. Кіру: одан кейін OB/IFVG-ге қайтып, бағыт бойынша сыртында жабылу. IFVG: бұрынғы FVG-дің алыс шекарасынан тыс жабылу. Killzone сессия баптауынан алынады. Бұл киттердің әрекетін дәлелдемейді және пайдаға кепіл емес. Әр таймфрейм бөлек талданады; кіші таймфреймдегі 3/3 — бөлек растау.',
    en:'ICT 2: M5/M15/H1/H4. Eight-bar compression (range <= 3 average candle ranges), one-sided sweep/reclaim, later displacement across the opposite boundary (body >= prior eight-bar average range), then a later OB/IFVG rejection. IFVG requires a close through the far FVG boundary. Killzones use configured sessions. Each timeframe is analyzed separately; lower-timeframe 3/3 is a separate confirmation sequence. This candle model cannot identify whales or guarantee profits.'};
  const id='strategy:template:ict2',at='2026-10-24T00:00:00.000Z';
  db.prepare(`INSERT INTO strategies(id,name,description,created_at,updated_at,markets_json,timeframes_json,is_template,template_key,translations_json) VALUES(?,?,?,?,?,?,?,1,'ict2',?)`).run(id,'ICT 2 — Power of Three / IFVG',description.ru,at,at,JSON.stringify(['EURUSD','GBPUSD','XAUUSD','BTCUSDT','ETHUSDT']),JSON.stringify(['M5','M15','H1','H4']),JSON.stringify(Object.fromEntries(Object.entries(description).map(([lang,text])=>[lang,{name:'ICT 2 — Power of Three / IFVG',description:text}]))));
  const rules=[
    ['htfBias','Контекст H4/H1 и целевая ликвидность отмечены до входа.','H4/H1 контексті мен мақсатты өтімділік кіруге дейін белгіленді.','Mark H4/H1 context and target liquidity before entry.'],
    ['htfBias','Рабочий таймфрейм M5/M15 выбран, контекст не противоречит плану.','M5/M15 жұмыс таймфреймі таңдалды, контекст жоспарға қайшы емес.','Choose M5/M15 execution timeframe and check context.'],
    ['structure','Накопление: границы восьмисвечного узкого диапазона отмечены.','Жинақталу: сегіз шамдық тар диапазон шекаралары белгіленді.','Mark the eight-candle compression range.'],
    ['liquidity','Манипуляция: одна граница проколота с закрытием обратно внутри.','Манипуляция: бір шекара тесіліп, шам диапазон ішінде жабылды.','Confirm a one-sided sweep and close back inside.'],
    ['liquidity','Внутренние максимумы и минимумы отмечены; снятые уровни не используются повторно.','Ішкі максимумдар мен минимумдар белгіленді; алынған деңгей қайталанбайды.','Mark internal confirmed pivots and retire consumed liquidity.'],
    ['structure','После sweep подтверждён импульс за противоположную границу диапазона.','Sweep-тен кейін қарсы шекара сыртындағы импульс расталды.','Confirm later displacement beyond the opposite range boundary.'],
    ['entryTrigger','OB выбран как последняя противоположная свеча перед импульсом.','OB импульс алдындағы соңғы қарсы шам ретінде таңдалды.','Identify the last opposing candle before displacement as OB.'],
    ['entryTrigger','Для IFVG требуется закрытие через дальнюю границу исходного FVG.','IFVG үшін бастапқы FVG алыс шекарасынан тыс жабылу қажет.','IFVG requires a close through the original gap’s far boundary.'],
    ['entryTrigger','Возврат в OB или IFVG и направленное закрытие произошли на более поздней свече.','OB не IFVG-ге қайту және бағытталған жабылу кейінгі шамда орындалды.','Wait for a later OB or IFVG retest and directional rejection.'],
    ['risk','SL за экстремумом sweep; RR, комиссия и риск проверены заранее.','SL sweep экстремумынан тыс; RR, комиссия және тәуекел алдын ала тексерілді.','Place stop beyond the sweep and verify RR, costs and risk.'],
    ['session','Время соответствует настроенному killzone; новости проверены отдельно.','Уақыт бапталған killzone-ға сәйкес; жаңалықтар бөлек тексерілді.','Check the configured killzone and review news separately.'],
  ];
  const insert=db.prepare(`INSERT INTO strategy_rules(id,strategy_id,text,sort_order,is_required,created_at,updated_at,group_key,translations_json) VALUES(?,?,?,?,1,?,?,?,?)`);
  rules.forEach(([group,ru,kk,en],i)=>insert.run(`${id}:rule:${i+1}`,id,ru,i,at,at,group,JSON.stringify({ru,kk,en})));
  db.prepare('INSERT INTO strategy_analysis(strategy_id,analyzer_id) VALUES(?,?)').run(id,'ict2');
}};

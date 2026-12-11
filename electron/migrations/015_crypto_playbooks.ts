import type { Migration } from './index.js';
export const migration: Migration = { version:15, up(db) {
  const at=new Date().toISOString();
  const englishRules: Record<string,string[]> = {
    smc:['Define the higher-timeframe range, swing points and direction; skip unclear context.','Choose the area of interest before price arrives and align it with the higher range.','Mark the swing highs and lows that define structure.','Confirm a structure break or shift with a candle close beyond the chosen level.','Mark nearby liquidity above highs and below lows before entry.','Confirm a liquidity sweep and return into the range; a wick alone is insufficient.','Wait for price to return to the planned area after structure confirmation; do not chase.','Wait for the entry trigger to finish and record invalidation.','Place the stop beyond invalidation, define the target and calculate size within your risk limit.','Check the planned time window, timezone, news and daily limits.'],
    ict:['Choose the higher-timeframe scenario and target liquidity; skip conflicting context.','Mark significant highs and lows of the previous period before the session.','Confirm the planned liquidity sweep; the opposite target must remain unfilled.','Confirm directional displacement with a close beyond the structure pivot.','Identify a three-candle FVG with non-overlapping first and third candle ranges.','Wait for a return into the selected FVG with entry and invalidation already defined.','Confirm the trigger before the target is reached; do not chase a missed entry.','Place the stop at structure invalidation and verify target distance against your plan.','Calculate size from the original stop and available risk budget; respect daily loss and repeat-attempt limits.','Confirm the signal is inside the chosen session window; check timezone, daylight saving and news exceptions.'],
    snr:["Identify the higher-timeframe trend or range and nearby support and resistance zones.","Define the working zone from visible swings and price reactions before the current approach.","Choose one scenario: a zone reaction or a confirmed breakout and retest; do not change conditions after entry.","Mark nearby highs and lows beyond the zone where a temporary false breakout could occur.","Verify space from entry to the target before the next opposing zone; do not place the target beyond an overlooked obstacle.","For a reaction, confirm a close away from the boundary; for a breakout, confirm a close beyond the zone and its retest.","Wait for the confirmation candle to close; define entry, stop and invalidation before executing.","Place the stop beyond zone invalidation and the target near the next significant zone, consistent with your risk/reward plan.","Calculate size from the original stop distance; do not exceed per-trade or daily risk limits.","Confirm the session fits your plan; check timezone, news, spread and execution conditions."],
  };
  for(const key of ['smc','ict','snr']) {
    const id=`strategy:template:${key}`;
    db.prepare(`UPDATE strategies SET translations_json=json_set(translations_json,'$.en',json(?)) WHERE id=?`).run(JSON.stringify({name:key.toUpperCase(),description:'Example checklist. Clone it and define your own entry, invalidation, risk and session rules. It does not guarantee performance.'}),id);
    englishRules[key]!.forEach((text,index)=>db.prepare(`UPDATE strategy_rules SET translations_json=json_set(translations_json,'$.en',?) WHERE id=?`).run(text,`${id}:rule:${index+1}`));
  }
  const rules=[
    ['htfBias','Направление H1/H4 определено','H1/H4 бағыты анықталды','The H1/H4 direction is defined'],
    ['structure','Уровень и условие отмены отмечены','Деңгей мен жою шарты белгіленді','The level and invalidation are marked'],
    ['liquidity','Спред и объём позволяют исполнить размер','Спред пен көлем мәміле мөлшеріне сай','Spread and volume support the intended size'],
    ['entryTrigger','Свеча подтверждения закрылась','Растау шамы жабылды','The confirmation candle has closed'],
    ['entryTrigger','Ретест удержал уровень; импульс не догоняю','Ретест деңгейді сақтады; импульсті қуаламаймын','The retest held; I am not chasing the move'],
    ['risk','Стоп, цель, размер и комиссия рассчитаны','Стоп, мақсат, мөлшер және комиссия есептелді','Stop, target, size and fees are calculated'],
    ['risk','Для фьючерсов проверены funding и ликвидация','Фьючерсте funding пен ликвидация тексерілді','For futures, funding and liquidation are checked'],
    ['session','Новости и ликвидность текущего часа проверены','Жаңалықтар мен ағымдағы өтімділік тексерілді','News and current market liquidity are checked'],
  ];
  for(const [key,venue,ru,kk,en] of [['breakout','Binance','Крипто · пробой','Крипто · бұзып өту','Crypto breakout'],['pullback','Bybit','Крипто · откат','Крипто · кері шегіну','Crypto pullback']]) {
    const id=`strategy:template:crypto-${key}`;
    const translations=Object.fromEntries([['ru',ru],['kk',kk],['en',en]].map(([lang,name])=>[lang,{name,description:lang==='en'?'Manual crypto checklist. Clone and adapt to spot or linear futures; no automated trading.':lang==='kk'?'Спот немесе сызықтық фьючерс үшін қолмен толтырылатын үлгі. Көшіріп, өз шарттарыңызды жазыңыз.':'Ручной чек-лист для спота или линейных фьючерсов. Клонируйте и задайте свои условия.'}]));
    db.prepare(`INSERT INTO strategies(id,name,description,created_at,updated_at,markets_json,timeframes_json,is_template,translations_json) VALUES (?,?,?,?,?,?,?,1,?)`).run(id,ru,translations.ru.description,at,at,JSON.stringify([venue,'Binance','Bybit','BTCUSDT','ETHUSDT'].filter((v,i,a)=>a.indexOf(v)===i)),JSON.stringify(['M15','H1','H4']),JSON.stringify(translations));
    rules.forEach(([group,ru,kk,en],index)=>{
      if(key==='pullback'&&index===3){ru='Откат завершён, свеча закрылась по направлению тренда';kk='Кері шегіну аяқталып, шам тренд бағытымен жабылды';en='The pullback ended with a candle close in the trend direction';}
      db.prepare(`INSERT INTO strategy_rules(id,strategy_id,text,sort_order,is_required,created_at,updated_at,group_key,translations_json) VALUES (?,?,?,?,1,?,?,?,?)`).run(`${id}:rule:${index+1}`,id,ru,index,at,at,group,JSON.stringify({ru,kk,en}));
    });
  }
} };

export const sequenceRu = {
  otherStrategies: 'Другие стратегии · выбор ТФ',
  bias: 'Направление старшего таймфрейма',
  waiting: 'Ожидание зоны', zone: '1/3 · Цена в зоне', sweep: '2/3 · Ликвидность снята',
  entry: '3/3 · Структура подтверждена', cancelled: 'Сценарий отменён', expired: 'Сценарий истёк',
  paused: 'Ожидание свежих данных', noLower: 'Для подтверждения выберите основной период M5 или выше',
  timeframe: 'Младший период подтверждения', structure: 'Уровень слома', reference: 'Ориентир входа на закрытии',
  rawAnalysis: 'Исходная модель и её статистика',
  statistics: 'Статистика исходной модели не оценивает вероятность этой трёхэтапной последовательности.',
  help: 'ICT/SMC работают только по направлению основного таймфрейма; при нейтральной структуре входов нет. Подтвержденный разворот старшего ТФ может разрешить обратный сигнал. ICT и SMC используют общий движок. Звук только на подтверждённом этапе 3/3. Этапы 1/3 и 2/3 отображаются без звука: касание активной FVG/IFVG/OB или уровня SNR → вынос подтверждённого локального экстремума с возвратом → закрытие за противоположным экстремумом. Каждый шаг требует отдельной закрытой свечи младшего периода. Пивоты подтверждаются двумя свечами слева и справа. SL — за экстремумом снятия ликвидности, TP — 2R, без спреда и комиссий. Ожидание ограничено 24 свечами, готовый ориентир — 3 свечами. Пробой отменяет сценарий. При запуске, смене периода и восстановлении старой истории звуки не повторяются. Одна последовательность на зону за сеанс приложения. Forex обновляется примерно раз в минуту; приложение должно оставаться открытым. Подтверждение не гарантирует прибыль.',
};
export const sequenceKk = {
  otherStrategies: 'Басқа стратегиялар · кезең таңдау',
  bias: 'Үлкен таймфрейм бағыты',
  waiting: 'Зонаны күту', zone: '1/3 · Баға зонаға келді', sweep: '2/3 · Өтімділік алынды',
  entry: '3/3 · Құрылым расталды', cancelled: 'Сценарий тоқтатылды', expired: 'Сценарий мерзімі өтті',
  paused: 'Жаңа деректерді күту', noLower: 'Растау үшін негізгі кезеңді M5 немесе жоғары таңдаңыз',
  timeframe: 'Растайтын кіші таймфрейм', structure: 'Құрылымның бұзылу деңгейі', reference: 'Шам жабылғандағы кіру бағдары',
  rawAnalysis: 'Бастапқы модель және оның статистикасы',
  statistics: 'Бастапқы модель статистикасы осы үш қадамның табыс ықтималдығын көрсетпейді.',
  help: 'ICT/SMC тек негізгі таймфрейм бағытымен жұмыс істейді; бейтарап бағытта сигнал жоқ. M15 бағыты өзгерсе, кері сигнал мүмкін. ICT пен SMC бір қозғалтқышты қолданады. Дыбыс тек расталған 3/3 кезеңінде шығады. 1/3 және 2/3 үнсіз көрсетіледі: белсенді FVG/IFVG/OB зонасына не SNR деңгейіне келу → расталған жергілікті экстремумнан өтіп, кері жабылу → қарсы экстремумнан әрі жабылу. Әр қадам кіші таймфреймнің бөлек жабылған шамында расталады. Экстремум екі сол және екі оң шаммен расталады. SL — өтімділік алынған экстремумда, TP — 2R; спред пен комиссия кірмейді. Күту мерзімі — 24 шам, дайын бағдар — 3 шам. Шарт бұзылса, сценарий тоқтайды. Қосылғанда, кезең ауысқанда және ескі тарих келгенде дыбыс қайталанбайды. Қолданба сеансында әр зонаға бір тізбек. Forex шамамен минутына бір рет жаңарады; қолданба ашық болуы керек. Растау табысқа кепілдік бермейді.',
};
export const sequenceEn = {
  otherStrategies: 'Other strategies · custom timeframes',
  bias: 'Higher-timeframe direction',
  waiting: 'Waiting for a zone', zone: '1/3 · Zone reached', sweep: '2/3 · Liquidity swept',
  entry: '3/3 · Structure confirmed', cancelled: 'Setup cancelled', expired: 'Setup expired',
  paused: 'Waiting for fresh data', noLower: 'Select a main timeframe of M5 or higher for confirmation',
  timeframe: 'Confirmation timeframe', structure: 'Structure break level', reference: 'Entry reference at candle close',
  rawAnalysis: 'Original model and statistics',
  statistics: 'Original model statistics do not estimate the probability of this three-stage sequence.',
  help: 'ICT/SMC require alignment with the main timeframe structure; neutral bias blocks entries. A confirmed HTF reversal may allow the opposite signal. ICT and SMC share one detector. Sound only at confirmed stage 3/3. Stages 1/3 and 2/3 are silent: touch an active FVG/IFVG/OB or SNR level → sweep and reclaim a confirmed local pivot → close beyond the opposite pivot. Each stage needs a separate closed lower-timeframe candle. Pivots require two bars on each side. SL is the sweep extreme; TP is 2R, excluding spread and fees. Waiting expires after 24 bars; an entry reference lasts 3 bars. Invalidation cancels the setup. Startup, timeframe changes and recovered old history do not replay sounds. One sequence per zone per app session. Forex polls about once a minute; keep the app open. Confirmation does not guarantee profit.',
};

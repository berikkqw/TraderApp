import type { Language } from './settings.js';
import type { Strategy } from './strategies.js';

const l = (ru: string, kk: string, en: string): Record<Language, string> => ({ ru, kk, en });
export type CourseId = 'smc' | 'ict' | 'ict2' | 'snr' | 'breakout' | 'pullback' | 'custom';
export function courseFor(strategy: Strategy): CourseId {
  if (strategy.templateKey === 'ict-smc-h1') return 'ict';
  if (strategy.templateKey === 'trend') return 'pullback';
  if (strategy.templateKey) return strategy.templateKey;
  if (strategy.id === 'strategy:template:crypto-breakout') return 'breakout';
  if (strategy.id === 'strategy:template:crypto-pullback') return 'pullback';
  return 'custom';
}
export const courseUi = {
  title: l('Мини-курс', 'Шағын курс', 'Mini course'),
  tabs: [l('1 · Идея', '1 · Идея', '1 · Idea'), l('2 · На графике', '2 · Графикте', '2 · Chart'), l('3 · Риск и R', '3 · Тәуекел және R', '3 · Risk & R'), l('4 · Практика', '4 · Жаттығу', '4 · Practice')],
  next: l('Далее', 'Келесі', 'Next'),
  previous: l('Назад', 'Артқа', 'Back'),
  terms: l('Словарь простыми словами', 'Қарапайым сөздік', 'Plain-language glossary'),
  invalidation: l('Когда идея перестаёт работать', 'Идея қашан жарамсыз болады', 'When the idea is invalidated'),
  steps: l('Как читать этот пример', 'Мысалды қалай оқу керек', 'How to read this example'),
  illustration: l('Учебная схема BUY, не реальные котировки и не текущий сигнал. Номера соответствуют шагам ниже.', 'BUY оқу сызбасы: нақты баға немесе ағымдағы сигнал емес. Нөмірлер төмендегі қадамдарға сәйкес.', 'Illustrative BUY setup, not real prices or a live signal. Numbers match the steps below.'),
  model: l('Как это связано с приложением', 'Қолданбамен байланысы', 'How this relates to the app'),
  caution: l('Это объяснение модели, а не обещание доходности. Один паттерн не гарантирует движение цены.', 'Бұл — модель түсіндірмесі, табыс кепілдігі емес. Бір паттерн бағаның бағытына кепіл болмайды.', 'This explains a model, not a promise of returns. A pattern cannot guarantee price direction.'),
  riskTitle: l('1R — заранее запланированный риск', '1R — алдын ала жоспарланған тәуекел', '1R is your planned risk'),
  riskText: l('Условный BUY: вход 100, SL 98, TP 104. Расстояние до SL = 2, до TP = 4; R:R = 1:2. Если 1R = 10 $, результат у SL около −10 $, у TP около +20 $ до комиссии и проскальзывания. При SELL направления обратные.', 'Шартты BUY: кіру 100, SL 98, TP 104. SL-ге дейін 2, TP-ге дейін 4; R:R = 1:2. Егер 1R = 10 $ болса, SL-де шамамен −10 $, TP-де +20 $ — комиссия мен сырғуға дейін. SELL үшін бағыттар кері.', 'Illustrative BUY: entry 100, SL 98, TP 104. Stop distance = 2, target distance = 4; R:R = 1:2. With 1R = $10, the stop means about −$10 and the target +$20 before costs and slippage. Reverse directions for SELL.'),
  sizing: l('Размер позиции считают после выбора SL, по спецификации инструмента и валюте счёта. Плечо не уменьшает риск: оно меняет требуемую маржу. Фьючерсы также имеют риск ликвидации и funding; спот обычно не позволяет обычный SELL без заимствования.', 'Позиция көлемі SL таңдалғаннан кейін құрал сипаттамасы мен шот валютасына сай есептеледі. Иық тәуекелді азайтпайды, маржаны өзгертеді. Фьючерсте ликвидация және funding бар; спотта қарызсыз кәдімгі SELL әдетте жоқ.', 'Size the position after choosing the stop, using instrument specs and account currency. Leverage changes margin, not price risk. Futures also involve liquidation and funding; ordinary spot generally cannot be shorted without borrowing.'),
  quiz: l('Проверь себя', 'Өзіңді тексер', 'Check your understanding'),
  question: l('Вход 100, SL 98, TP 104. Что означает 1:2?', 'Кіру 100, SL 98, TP 104. 1:2 нені білдіреді?', 'Entry 100, SL 98, TP 104. What does 1:2 mean?'),
  answers: [l('Вероятность прибыли — 200%', 'Пайда ықтималдығы — 200%', 'A 200% chance of profit'), l('Цель вдвое дальше стопа; это не вероятность', 'Мақсат стоптан екі есе алыс; бұл ықтималдық емес', 'Target distance is twice stop distance, not a probability'), l('Можно потерять только 2% при любом объёме', 'Кез келген көлемде тек 2% жоғалтады', 'Every position size can lose only 2%')],
  correct: l('Верно. R:R описывает расстояния/плановый результат, а не шанс победы.', 'Дұрыс. R:R — арақашықтық/жоспарлы нәтиже, жеңіс ықтималдығы емес.', 'Correct. R:R describes distances/planned outcomes, not a win probability.'),
  incorrect: l('Попробуй ещё: 4 ÷ 2 = 2R. Процент успеха из этого не следует.', 'Қайта ойлан: 4 ÷ 2 = 2R. Бұдан жеңіс пайызы шықпайды.', 'Try again: 4 ÷ 2 = 2R. This does not tell you the win rate.'),
  practice: l('Найди на историческом графике один пример и один ложный сигнал. Отметь контекст, подтверждение, вход, SL и TP до просмотра следующих свечей. Затем пройди собственный чек-лист ниже и запиши результат в журнал.', 'Тарихи графиктен бір мысал және бір жалған сигнал тап. Келесі шамдарға қарамай тұрып контекст, растау, кіру, SL, TP белгіле. Содан кейін төмендегі өз чек-листіңді өтіп, нәтижені журналға жаз.', 'Find one historical example and one failed setup. Mark context, confirmation, entry, SL and TP before revealing later candles. Then use your checklist below and journal the result.'),
  rules: l('Твои правила для этой стратегии', 'Осы стратегиядағы ережелерің', 'Your strategy rules'),
  noRules: l('Добавь измеримые правила через «Изменить»: что должно случиться, когда пропустить вход и где отмена идеи.', '«Өзгерту» арқылы нақты ережелер қос: не болуы керек, қашан кірмеу керек, идея қай жерде бұзылады.', 'Add measurable rules via Edit: what must happen, when to skip, and where the idea fails.'),
  sources: l('Дополнительно: CME — уровни и размер позиции', 'Қосымша: CME — деңгейлер және позиция көлемі', 'Further reading: CME on levels and position sizing'),
};

export const courses = {
  ict2: {
    title:l('ICT 2 · PO3 / OB / IFVG','ICT 2 · PO3 / OB / IFVG','ICT 2 · PO3 / OB / IFVG'),
    intro:l('H4 и H1 должны совпасть по направлению последнего подтверждённого BOS/CHoCH. Затем M15: PO3 и зона; M5: касание → снятие ликвидности → слом структуры. Звук только 3/3. При конфликте направлений или отсутствии данных сигнал блокируется.','H4 пен H1 соңғы расталған BOS/CHoCH бағыты бойынша сәйкес болуы керек. Сосын M15: PO3 және аймақ; M5: аймаққа келу → ликвидтілікті алу → құрылымның бұзылуы. Дыбыс тек 3/3 кезінде. Бағыт қайшы болса немесе дерек жетпесе, сигнал берілмейді.','H4 and H1 must agree on the latest confirmed BOS/CHoCH direction. Then M15: PO3 and a zone; M5: touch → liquidity sweep → structure close. Sound only at 3/3. Conflicting bias or missing data blocks alerts.'),
    steps:[
      l('1 · Отметь узкий диапазон из 8 свечей и внутренние подтверждённые экстремумы.','1 · 8 шамдық тар диапазон мен ішкі расталған экстремумдарды белгіле.','1 · Mark an eight-bar compression range and confirmed internal pivots.'),
      l('2 · Дождись прокола одной границы и закрытия обратно внутри; двойной sweep пропускается.','2 · Бір шекараны тесіп, іште жабылуды күт; екі жақты sweep өткізіледі.','2 · Wait for a one-sided wick and close back inside; reject a two-sided sweep.'),
      l('3 · Поздний импульс должен закрыться за противоположной границей. OB — последняя противоположная свеча. IFVG возникает при закрытии через дальнюю границу FVG.','3 · Кейінгі импульс қарсы шекарадан тыс жабылады. OB — соңғы қарсы шам. IFVG — FVG алыс шекарасынан тыс жабылу.','3 · Later displacement closes across the opposite boundary. OB is the last opposing candle. IFVG forms on a close through the far FVG boundary.'),
      l('4 · Более поздний возврат в OB/IFVG и направленное закрытие внутри killzone дают кандидат на вход.','4 · Кейін OB/IFVG-ге қайтып, killzone ішінде бағытталған жабылу кіру үміткерін береді.','4 · A later OB/IFVG rejection during a configured killzone produces an entry candidate.')],
    invalidation:l('Выход за экстремум sweep или 24 свечи ожидания отменяют сценарий.','Sweep экстремумынан шығу немесе 24 шам күту сценарийді жояды.','A sweep-extreme violation or 24 bars of waiting cancels the setup.'),
    model:l('Модель требует последовательности, а не одного паттерна. Killzone использует включённые сессии в настройках. Балл confluence не является вероятностью.','Модель бір паттернді емес, оқиғалар тізбегін күтеді. Killzone баптаудағы қосылған сессияларды қолданады. Confluence балы ықтималдық емес.','The model requires a sequence, not one pattern. Killzones use enabled sessions in Settings. Confluence score is not a probability.')
  },
  smc: {
    title: l('SMC · структура и ликвидность', 'SMC · құрылым және өтімділік', 'SMC · structure & liquidity'),
    intro: l('Тип: анализ структуры цены. Сначала ищем последовательность максимумов и минимумов, затем реакцию на известные уровни. «Smart money» — название подхода: по свечам нельзя доказать действия конкретного крупного участника.', 'Түрі: баға құрылымын талдау. Алдымен максимум мен минимум тізбегін, кейін белгілі деңгейлерге реакцияны қараймыз. «Smart money» — тәсіл атауы; шамдар нақты ірі қатысушының әрекетін дәлелдемейді.', 'Type: price-structure analysis. Start with the sequence of highs and lows, then reactions at known levels. “Smart money” is a label: candles do not prove what a particular institution did.'),
    steps: [
      l('1 · Контекст: HH и HL — более высокий максимум и минимум; это восходящая структура.', '1 · Контекст: HH және HL — жоғарылаған максимум мен минимум; бұл өсу құрылымы.', '1 · Context: HH and HL are a higher high and higher low, an upward structure.'),
      l('2 · BOS: свеча закрылась выше уже подтверждённого максимума. Один прокол тенью не равен BOS.', '2 · BOS: шам бұрын расталған максимумнан жоғары жабылды. Тек көлеңкенің өтуі BOS емес.', '2 · BOS: a candle closes above an already confirmed high. A wick alone is not BOS.'),
      l('3 · Зона интереса: OB — последняя противоположная свеча перед импульсом; FVG — зазор между 1-й и 3-й свечой. Это области наблюдения, не автоматический вход.', '3 · Қызығушылық аймағы: OB — импульс алдындағы соңғы қарсы шам; FVG — 1-ші және 3-ші шам арасындағы саңылау. Бұлар бақылау аймақтары, автоматты кіру емес.', '3 · Area of interest: OB is the last opposing candle before displacement; FVG is a gap between candles 1 and 3. These are observation zones, not automatic entries.'),
      l('4 · План: дождаться выбранного подтверждения, определить отмену идеи и цель. Возврат в зону возможен, но не обязателен.', '4 · Жоспар: таңдалған растауды күтіп, идеяның бұзылу жерін және мақсатты белгіле. Аймаққа қайтуы мүмкін, бірақ міндетті емес.', '4 · Plan: wait for your chosen confirmation and define invalidation and target. A return to the zone is possible, not mandatory.'),
    ],
    invalidation: l('Закрытие против опорной структуры или достижение заранее выбранного SL. Не расширяй стоп только ради сохранения идеи.', 'Тірек құрылымға қарсы жабылу немесе алдын ала қойылған SL-ге жету. Идеяны сақтау үшін стопты кеңейтпе.', 'A close against the reference structure or the predefined stop invalidates the plan. Do not widen a stop just to preserve the idea.'),
    model: l('TraderApp использует подтверждённые свинги, закрытия BOS/CHoCH и снятие ликвидности. OB/FVG добавляют контекст; учебный сценарий возврата не означает, что алгоритм обязательно ждёт такой вход.', 'TraderApp расталған свингтерді, BOS/CHoCH жабылуын және өтімділікті алуды қолданады. OB/FVG контекст береді; оқу сызбасындағы қайту алгоритмнің дәл осындай кіруді күтетіні емес.', 'TraderApp uses confirmed swings, BOS/CHoCH closes and liquidity sweeps. OB/FVG provide context; the illustrated return does not mean the algorithm always waits for that entry.'),
  },
  ict: {
    title: l('ICT · время, снятие ликвидности, FVG', 'ICT · уақыт, өтімділікті алу, FVG', 'ICT · timing, liquidity sweep & FVG'),
    intro: l('Тип: внутридневной контекст цены и времени. Рассматриваем снятие уровня, сильное движение и оставшийся FVG. Здесь показана упрощённая интерпретация, а не полный авторский курс ICT.', 'Түрі: күн ішіндегі баға мен уақыт контексті. Деңгейден өтуді, күшті қозғалысты және қалған FVG-ді қараймыз. Мұнда ICT авторының толық курсы емес, ықшам түсіндірме берілген.', 'Type: intraday price-and-time context. Examine a level sweep, displacement and the FVG left behind. This is a simplified interpretation, not the creator’s full ICT course.'),
    steps: [
      l('1 · Отметь время: killzone — выбранное окно наблюдения. Упрощённый фильтр приложения принимает любую включённую сессию из Настроек, включая Asia.', '1 · Уақытты белгіле: killzone — таңдалған бақылау аралығы. Қолданбаның ықшам сүзгісі Баптауларда қосылған кез келген сессияны, Азияны да қабылдайды.', '1 · Mark the time: a killzone is a chosen observation window. The app’s simplified filter accepts any enabled Settings session, including Asia.'),
      l('2 · Снятие ликвидности: цена прошла равные минимумы и закрылась обратно выше. Это не доказывает будущий разворот.', '2 · Өтімділікті алу: баға тең минимумдардан төмен өтіп, қайта жоғары жабылды. Бұл алдағы бұрылысты дәлелдемейді.', '2 · Liquidity sweep: price passes equal lows and closes back above. This does not prove a future reversal.'),
      l('3 · Бычий FVG: максимум свечи A ниже минимума свечи C. Прямоугольник между ними — диапазон, не «пустота без сделок».', '3 · Өсу FVG: A шамының максимумы C шамының минимумынан төмен. Арадағы төртбұрыш — аймақ, «мүлде сауда болмаған бос жер» емес.', '3 · Bullish FVG: candle A’s high is below candle C’s low. The rectangle is a price interval, not proof that no trading occurred there.'),
      l('4 · Возврат в FVG — отдельный сценарий для проверки. Нужны подтверждение и SL; заполнение FVG не гарантировано.', '4 · FVG-ге қайту — тексеруге арналған бөлек сценарий. Растау мен SL керек; FVG толуы кепілденбейді.', '4 · A return to the FVG is a separate scenario to test. It needs confirmation and a stop; a fill is not guaranteed.'),
    ],
    invalidation: l('Нет подходящего временного окна, подтверждения или допустимого риска — пропуск. Пробой опорного минимума отменяет показанный BUY-сценарий.', 'Тиісті уақыт, растау немесе рұқсатты тәуекел жоқ болса — өткізіп жібер. Тірек минимумның бұзылуы көрсетілген BUY сценарийін жояды.', 'Skip without a suitable time window, confirmation or acceptable risk. Breaking the reference low invalidates the illustrated BUY scenario.'),
    model: l('ICT в TraderApp использует общий движок SMC с фильтром сессии по умолчанию. Это не отдельная AI-модель и не точная копия всех правил ICT.', 'TraderApp ICT әдепкі сессия сүзгісі бар ортақ SMC қозғалтқышын қолданады. Бұл бөлек AI-модель немесе барлық ICT ережесінің дәл көшірмесі емес.', 'TraderApp ICT shares the SMC engine with a default session filter. It is not a separate AI model or an exact implementation of all ICT rules.'),
  },
  snr: {
    title: l('SNR · поддержка, сопротивление, ретест', 'SNR · қолдау, қарсылық, ретест', 'SNR · support, resistance & retest'),
    intro: l('Тип: торговая идея вокруг уровней. Поддержка — область реакции снизу, сопротивление — сверху. Уровень может быть пробит; несколько касаний не делают его непробиваемым.', 'Түрі: деңгейлер айналасындағы сауда идеясы. Қолдау — төмендегі, қарсылық — жоғарыдағы реакция аймағы. Деңгей бұзылуы мүмкін; көп жанасу оны мызғымас етпейді.', 'Type: a setup around price levels. Support is a reaction area below price; resistance is above. Levels can break, and repeated touches do not make them invincible.'),
    steps: [
      l('1 · Найди подтверждённые вершины возле одной цены. Это кандидаты в сопротивление.', '1 · Бір баға маңындағы расталған шыңдарды тап. Бұлар қарсылық үміткерлері.', '1 · Find confirmed highs near one price: candidates for resistance.'),
      l('2 · Пробой: закрытие свечи выше уровня, не только тень.', '2 · Бұзып өту: тек көлеңке емес, шам деңгейден жоғары жабылады.', '2 · Breakout: a candle closes above the level, not just a wick.'),
      l('3 · Ретест: более поздняя свеча вернулась к уровню и удержалась выше. Бывшее сопротивление может стать поддержкой.', '3 · Ретест: кейінгі шам деңгейге қайтып, жоғары ұсталды. Бұрынғы қарсылық қолдауға айналуы мүмкін.', '3 · Retest: a later candle revisits and holds above the level. Former resistance can become support.'),
      l('4 · Сопоставь вход, SL и цель. Для SELL схема зеркальная: пробой поддержки и возврат снизу.', '4 · Кіру, SL және мақсатты салыстыр. SELL үшін кері: қолдауды бұзып, төменнен қайту.', '4 · Compare entry, stop and target. SELL mirrors this: break support and return from below.'),
    ],
    invalidation: l('Закрытие обратно под пробитым сопротивлением отменяет ожидаемый бычий ретест в алгоритме. Уровень без подтверждения не даёт вход.', 'Бұзылған қарсылықтан қайта төмен жабылу алгоритмдегі өсу ретестін жояды. Расталмаған деңгей кіру сигналы емес.', 'A close back below broken resistance cancels the pending bullish retest in the algorithm. An unconfirmed level is not an entry.'),
    model: l('Движок группирует подтверждённые свинги по допуску, считает касания, различает пробой и более поздний ретест. Свинг доступен только после подтверждающих свечей.', 'Қозғалтқыш расталған свингтерді рұқсатты арақашықтықпен топтайды, жанасуды санайды, бұзып өту мен кейінгі ретестті ажыратады. Свинг тек растаушы шамдардан кейін белгілі болады.', 'The engine clusters confirmed swings by tolerance, counts touches and distinguishes breakout from later retest. A swing is available only after its confirming bars.'),
  },
  breakout: {
    title: l('Крипто · выход из диапазона', 'Крипто · диапазоннан шығу', 'Crypto · range breakout'),
    intro: l('Тип: ручной пробойный чек-лист для Binance/Bybit. Биржа — место исполнения, а не стратегия. Сначала выбери спот или конкретный фьючерс: издержки и риски отличаются.', 'Түрі: Binance/Bybit үшін қолмен орындалатын бұзып өту чек-листі. Биржа — орындалу орны, стратегия емес. Алдымен спот не нақты фьючерсті таңда: шығындары мен тәуекелі бөлек.', 'Type: manual breakout checklist for Binance/Bybit. An exchange is a venue, not a strategy. Choose spot or a specific futures contract first: costs and risks differ.'),
    steps: [
      l('1 · Заранее отметь границы диапазона.', '1 · Диапазон шекарасын алдын ала белгіле.', '1 · Mark range boundaries in advance.'),
      l('2 · Дождись закрытия за границей; не считай одну тень пробоем.', '2 · Шекарадан тыс жабылуды күт; бір көлеңке бұзып өту емес.', '2 · Wait for a close beyond the boundary; a wick is not enough.'),
      l('3 · Реши заранее: вход по пробою или после удержанного ретеста. Не меняй модель задним числом.', '3 · Алдын ала шеш: бұзып өткенде ме, әлде ұсталған ретесттен кейін бе. Модельді кейін өзгертіп түсіндірме.', '3 · Decide beforehand: breakout entry or held retest. Do not reinterpret the model afterwards.'),
      l('4 · Учти комиссию, спред, размер позиции, а для фьючерса — funding и ликвидацию.', '4 · Комиссия, спред, көлемді, фьючерс үшін funding және ликвидацияны ескер.', '4 · Include fees, spread, size and, for futures, funding and liquidation.'),
    ],
    invalidation: l('Возврат закрытием внутрь диапазона — признак неудачного пробоя. Пропусти сделку, если риск или ликвидность неприемлемы.', 'Диапазон ішіне қайта жабылу — сәтсіз бұзып өтудің белгісі. Тәуекел не өтімділік жарамсыз болса, өткізіп жібер.', 'A close back inside is evidence of a failed breakout. Skip if risk or liquidity is unacceptable.'),
    model: l('Это ручной шаблон. Автоанализ появится только после назначения поддерживаемой модели в Анализе; назначение SNR не превращает все пункты этого списка в код.', 'Бұл — қолмен қолданылатын үлгі. Автоталдау Анализде қолдаулы модель таңдалғанда ғана болады; SNR тағайындау барлық ережені кодқа айналдырмайды.', 'This is a manual template. Automatic analysis requires assigning a supported model in Analysis; choosing SNR does not encode every checklist rule.'),
  },
  pullback: {
    title: l('Крипто · откат по тренду', 'Крипто · трендтегі кері шегіну', 'Crypto · trend pullback'),
    intro: l('Тип: продолжение тренда после отката. Рост цены сам по себе не является условием входа. Нужно отличать откат от разрушения структуры.', 'Түрі: кері шегінуден кейін трендтің жалғасуы. Бағаның өсуі өзі кіру шарты емес. Кері шегіну мен құрылым бұзылуын ажырату керек.', 'Type: trend continuation after a pullback. Rising prices alone are not an entry condition. Distinguish a pullback from a structural failure.'),
    steps: [
      l('1 · Определи тренд на выбранном старшем таймфрейме.', '1 · Таңдалған үлкен таймфреймде трендті анықта.', '1 · Define the trend on the chosen higher timeframe.'),
      l('2 · Отметь зону возврата до её касания.', '2 · Қайту аймағын оған жетпей тұрып белгіле.', '2 · Mark a return zone before it is touched.'),
      l('3 · Дождись реакции и своего подтверждения. Падающая цена не обязана отскочить.', '3 · Реакция мен өз растауыңды күт. Түсіп келе жатқан баға міндетті түрде серпілмейді.', '3 · Wait for a reaction and your confirmation. A falling price does not have to bounce.'),
      l('4 · Заранее определи структурный SL и цель; проверь размер и издержки.', '4 · Құрылымдық SL мен мақсатты алдын ала қой; көлем мен шығынды тексер.', '4 · Predefine a structural stop and target; verify sizing and costs.'),
    ],
    invalidation: l('Потеря опорного минимума меняет бычью идею. Не усредняй автоматически убыточную позицию.', 'Тірек минимумның жоғалуы өсу идеясын өзгертеді. Шығынды позицияны автоматты орташалама.', 'Losing the reference low changes the bullish thesis. Do not automatically average down a losing position.'),
    model: l('Это ручной шаблон. Назначенный SMC/SNR анализирует свои формальные паттерны; он не читает произвольное описание тренда или чек-листа.', 'Бұл — қолмен қолданылатын үлгі. Тағайындалған SMC/SNR өз нақты паттерндерін талдайды; еркін тренд сипаттамасын не чек-лист мәтінін түсінбейді.', 'This is a manual template. Assigned SMC/SNR models analyze their formal patterns, not arbitrary trend descriptions or checklist prose.'),
  },
  custom: {
    title: l('Моя стратегия · от идеи к правилам', 'Менің стратегиям · идеядан ережеге', 'My strategy · turn ideas into rules'),
    intro: l('Тип определяешь ты: пробой, откат, разворот или диапазон. Ниже — универсальный конструктор обучения. Твои фактические правила показаны в «Практике»; название стратегии не определяет алгоритм.', 'Түрін өзің таңдайсың: бұзып өту, шегіну, бұрылу немесе диапазон. Төменде жалпы оқу құрылымы. Нақты ережелерің «Жаттығуда» көрсетіледі; атауы алгоритмді анықтамайды.', 'You define the type: breakout, pullback, reversal or range. This is a general learning framework. Practice shows your actual rules; the strategy name does not determine its algorithm.'),
    steps: [
      l('1 · Контекст: какие рынок, таймфрейм и сессия подходят?', '1 · Контекст: қай нарық, таймфрейм және сессия сәйкес?', '1 · Context: which market, timeframe and session qualify?'),
      l('2 · Триггер: какое измеримое событие подтверждает вход?', '2 · Триггер: қай өлшенетін оқиға кіруді растайды?', '2 · Trigger: which measurable event confirms entry?'),
      l('3 · Отмена: где идея неверна и где находится SL?', '3 · Жою: идея қай жерде қате және SL қайда?', '3 · Invalidation: where is the idea wrong and where is the stop?'),
      l('4 · Проверка: цель, риск, издержки и пример неудачного входа.', '4 · Тексеру: мақсат, тәуекел, шығын және сәтсіз кіру мысалы.', '4 · Review: target, risk, costs and an example of a failed entry.'),
    ],
    invalidation: l('Запиши условия пропуска до сделки: неполный чек-лист, неподходящее время, лимит риска или сломанная структура.', 'Мәмілеге дейін өткізіп жіберу шартын жаз: толық емес чек-лист, қолайсыз уақыт, тәуекел шегі немесе бұзылған құрылым.', 'Write skip conditions before the trade: incomplete checklist, wrong time, risk limit or broken structure.'),
    model: l('Авторский текст не создаёт новый анализатор. Привязка SMC/ICT/SNR в Анализе запускает именно выбранный алгоритм. Курс не изменяет твои правила или торговые данные.', 'Авторлық мәтін жаңа анализатор жасамайды. Анализдегі SMC/ICT/SNR байланысы дәл сол алгоритмді іске қосады. Курс ережелеріңді не сауда деректеріңді өзгертпейді.', 'Custom prose does not create a new analyzer. Binding SMC/ICT/SNR in Analysis runs that algorithm. This course does not modify your rules or trading data.'),
  },
};

export const glossary = [
  ['HH / HL', l('Максимум выше / минимум выше предыдущего.', 'Алдыңғысынан жоғары максимум / минимум.', 'A higher high / higher low than the previous one.')],
  ['LH / LL', l('Максимум ниже / минимум ниже предыдущего.', 'Алдыңғысынан төмен максимум / минимум.', 'A lower high / lower low than the previous one.')],
  ['BOS / CHoCH', l('BOS — пробой структуры; CHoCH — пробой против установленного направления. В приложении нужен пробой закрытием.', 'BOS — құрылымның бұзылуы; CHoCH — қалыптасқан бағытқа қарсы бұзылу. Қолданба жабылу арқылы растауды күтеді.', 'BOS breaks structure; CHoCH breaks against the established direction. The app requires a close break.')],
  ['FVG', l('Fair Value Gap: трёхсвечная зона между high первой и low третьей свечи при росте; при падении наоборот.', 'Fair Value Gap: өсуде бірінші шамның high және үшінші шамның low арасындағы үш шамдық аймақ; түсуде керісінше.', 'Fair Value Gap: on a bullish three-candle pattern, the interval between the first high and third low; reverse for bearish.')],
  ['OB', l('Order block: в этой модели последняя противоположная свеча перед движением. Не доказательство институционального ордера.', 'Order block: осы модельде қозғалыс алдындағы соңғы қарсы шам. Институционалдық ордердің дәлелі емес.', 'Order block: in this model, the last opposing candle before displacement; not proof of an institutional order.')],
  ['Sweep', l('Прокол известных максимумов/минимумов с закрытием обратно за уровень.', 'Белгілі максимум/минимумнан өтіп, қайта деңгейдің ішіне жабылу.', 'Passing known highs/lows and closing back inside the level.')],
  ['Premium / Discount', l('Верхняя / нижняя половина выбранного диапазона. Середина — 50%; это не оценка справедливой стоимости.', 'Таңдалған диапазонның жоғарғы / төменгі жартысы. Орта — 50%; бұл әділ құн бағасы емес.', 'Upper / lower half of a selected range. Midpoint is 50%; this is not a valuation of fair price.')],
  ['SL / TP / R', l('SL — стоп; TP — цель; R — единица начального риска. Реальные потери могут отличаться из-за исполнения.', 'SL — стоп; TP — мақсат; R — бастапқы тәуекел бірлігі. Орындалуға байланысты нақты шығын өзгеше болуы мүмкін.', 'SL is the stop, TP the target, R the initial risk unit. Execution can make actual losses differ.')],
] as const;

section(REPORT, 'Назначение и границы продукта', 'Purpose and product boundaries', '''
TraderApp — персональное настольное рабочее пространство трейдера для Windows. Автор проекта — Калдарбек Берик Муратулы. Приложение объединяет планирование, учет ручных и проп-счетов, просмотр подключенных биржевых и брокерских данных, анализ свечей, журнал и контроль риска. Пользователь получает возможность проследить цепочку от торговой идеи до фактического результата.
Основная цель — сделать решения и учет проверяемыми: какой счет использован, какая стратегия выбрана, какие условия наблюдались, какой риск был запланирован и что произошло после исполнения. Разделение счетов, валют и источников предотвращает смешение несопоставимых сумм.
Программа относится к аналитическим и учетным приложениям. Она не является торговым роботом, биржей, платежным сервисом или гарантией доходности. Биржевые адаптеры читают данные; торговые ордера пользователь размещает вне TraderApp. ИИ-помощник дополняет интерфейс, но не определяет итоговые сигналы и не получает неограниченное управление системой.
| Задача | Результат для пользователя |
| Подготовка сделки | План, чек-лист, вход, стоп, цель и расчет объема |
| Наблюдение рынка | Структуры, зоны, состояние подтверждения и уведомления |
| Учет результата | Отдельные счета, сделки, расходы, выплаты и история |
| Проверка дисциплины | Сопоставление плана и исполнения, дневные пределы, журнал |
| Анализ стратегии | Статистика по проверенным данным и отдельным выборкам |
Версия отчета соответствует функциональности 0.6.22. Техническое наличие модуля не означает доступность внешнего провайдера, полноту пользовательской истории или успешность стратегии на будущем рынке.
''', '''
TraderApp is a personal Windows desktop workspace for traders. The project author is Kaldarbek Berik Muratuly. It combines planning, manual and prop account records, connected exchange and broker data, candlestick analysis, journalling and risk monitoring. Users can follow the path from a trading idea to an actual result.
Its main purpose is to make decisions and accounting reviewable: which account was used, which strategy was chosen, which conditions were observed, what risk was planned and what happened after execution. Separating accounts, currencies and sources prevents incompatible amounts being mixed.
The product is an analytical and record-keeping application. It is not an execution bot, exchange, payment service or profit guarantee. Exchange adapters read data; users place trading orders outside TraderApp. The AI assistant supplements the interface but does not determine final signals or receive unrestricted system control.
| Task | User outcome |
| Trade preparation | Plan, checklist, entry, stop, target and quantity calculation |
| Market monitoring | Structures, zones, confirmation status and alerts |
| Result accounting | Separate accounts, trades, costs, payouts and history |
| Discipline review | Plan-to-execution comparison, daily limits and journal |
| Strategy analysis | Statistics from validated data and distinct samples |
This report describes version 0.6.22. A module’s existence does not guarantee provider availability, complete user history or future strategy performance.
''')

section(REPORT, 'Функциональная структура', 'Functional structure', '''
Интерфейс использует нижнюю панель основных групп и вложенные вкладки. Подписи и дополнительные пояснения доступны по наведению и через информационные элементы. Такой подход уменьшает постоянный объем текста, сохраняя доступ к подробностям.
| Область | Основные возможности |
| Обзор | Балансы и результаты по счетам, валютам и периоду; графики и статистика |
| Счета | Ручные, демо и проп-счета; Binance, Bybit, MT5 и MetaApi; импорт выписок |
| Защита счетов | Дневные пределы, риск открытых позиций, актуальность сигналов, связи с исполнениями |
| Анализ и графики | SNR, SMC, ICT 1, ICT 2; до четырех crypto и четырех Forex-карточек; разметка графиков |
| Планирование | Дневной план, стратегии и чек-листы, мастер сделки, расчет лота и USD-M риска |
| Разбор | Архив сделок, дневник, галерея снимков, календарь и импорт событий |
| Оповещения | Звук, Windows и Telegram для новых подтвержденных входов |
| Ассистент | Текст, голос, персонализация, ограниченные подтверждаемые действия |
Основные пользовательские сценарии связаны между собой. Сигнал может открыть расчет риска; подготовленный план сохраняет снимок правил; фактическая сделка сопоставляется с планом или сигналом; закрытие влияет на учет и последующий разбор. Изменение нынешнего шаблона не подменяет историческое основание сделки.
Биржевые снимки и журнал имеют разную природу. Снимок отражает состояние, полученное у провайдера в определенный момент. Журнал хранит события и связи. Поэтому сравнение баланса с прибылью за выбранные дни требует учитывать начальные остатки, переводы, комиссии, funding, незакрытые позиции и полноту периода.
''', '''
The interface uses a bottom dock for main groups and nested section tabs. Labels and additional explanations appear on hover or through information controls. This reduces persistent text while preserving access to details.
| Area | Main capabilities |
| Overview | Account, currency and period balances and results; charts and statistics |
| Accounts | Manual, demo and prop accounts; Binance, Bybit, MT5 and MetaApi; statement import |
| Account protection | Daily limits, open position risk, signal validity and execution associations |
| Analysis and charts | SNR, SMC, ICT 1, ICT 2; up to four crypto and four Forex cards; chart drawings |
| Planning | Daily plans, strategies and checklists, trade wizard, lot and USD-M sizing |
| Review | Trade archive, diary, screenshot gallery, calendar and event import |
| Alerts | Sound, Windows and Telegram for new confirmed entries |
| Assistant | Text, voice, personalisation and limited confirmed actions |
Core workflows are connected. A signal can open risk sizing; a prepared plan retains its rule snapshot; actual trades can be associated with a plan or signal; closes affect accounting and later review. Editing the current template does not replace a trade’s historical rationale.
Exchange snapshots and the journal represent different information. A snapshot describes provider state at a specific time. The journal stores events and associations. Comparing balance with profit over selected days therefore requires starting funds, transfers, commissions, funding, open positions and period completeness.
''')

section(REPORT, 'Архитектура и хранение данных', 'Architecture and data storage', '''
Технологическая основа: Electron 44.7, React 19.3, TypeScript 5.9, Vite 8, SQLite через better-sqlite3 13, Zustand и i18next. Графики реализованы с lightweight-charts и Recharts. Windows-пакет собирается electron-builder с установщиком NSIS.
## Уровни приложения
1. React renderer отображает страницы, формы, графики и состояние пользователя.
2. Preload предоставляет ограниченный типизированный интерфейс IPC между страницей и главным процессом.
3. Главный процесс Electron выполняет проверку входных данных, доступ к SQLite, операции с файлами, управление подключениями и системные уведомления.
4. Адаптеры внешних сервисов получают рыночные данные и снимки счетов; локальные Python-мосты используются для MT5 и голосового распознавания.
Renderer не имеет прямого Node.js-доступа. Используются context isolation, sandbox, политика содержимого и проверка отправителя IPC. Секреты хранятся через системное шифрование safeStorage. Это снижает вероятность случайного раскрытия, но не делает скомпрометированный компьютер безопасным.
Основная база установленной версии находится в каталоге %APPDATA%\\TraderApp. SQLite работает с журналом WAL. Изображения и вложения хранятся рядом в управляемых каталогах. Миграции последовательно обновляют схему; обратное открытие новой базы старой версией не считается безопасным способом отката.
Ручные денежные записи используют целочисленные сотые доли валюты. Биржевые суммы сохраняются как десятичные строки, чтобы не терять точность исходных активов. Расчет количества USD-M использует точную десятичную арифметику и округление вниз по шагу. Эти модели не следует смешивать: ручной счет не предназначен для произвольной точности криптокошелька.
Исторические снимки планов, правил проп-циклов и связей позволяют объяснить результат после изменения текущих настроек. Повторная синхронизация опирается на идентификаторы внешних записей и не должна создавать повторные реализации того же события.
''', '''
The stack uses Electron 44.7, React 19.3, TypeScript 5.9, Vite 8, SQLite through better-sqlite3 13, Zustand and i18next. Charts use lightweight-charts and Recharts. Windows packaging uses electron-builder with NSIS.
## Application layers
1. The React renderer displays pages, forms, charts and user state.
2. Preload exposes a limited typed IPC interface between the page and main process.
3. The Electron main process validates input, accesses SQLite, handles files, manages connections and displays system notifications.
4. Service adapters retrieve market data and account snapshots; local Python bridges support MT5 and speech recognition.
The renderer has no direct Node.js access. Context isolation, sandboxing, a content security policy and IPC sender checks are used. Secrets are stored through system-backed safeStorage encryption. These measures reduce accidental exposure but cannot make a compromised computer safe.
The installed database is under %APPDATA%\\TraderApp. SQLite uses WAL journalling. Images and attachments are kept in managed adjacent folders. Migrations update the schema sequentially; opening a newer database with an older version is not a safe rollback method.
Manual cash records use integer hundredths of the account currency. Exchange amounts are retained as decimal strings to preserve original asset precision. USD-M sizing uses exact decimal arithmetic with downward quantity-step rounding. These models are distinct: manual accounts are not arbitrary-precision crypto wallets.
Historical snapshots of plans, prop-cycle rules and associations keep results explainable after settings change. Repeated synchronisation relies on external record identifiers and must not duplicate realisations of the same event.
''')

section(REPORT, 'Источники данных и синхронизация', 'Data sources and synchronisation', '''
| Источник | Данные и существенное ограничение |
| Binance public Spot | Свечи и публичный поток для анализа; не USD-M свечи |
| Twelve Data | Forex-свечи, ключ и квоты провайдера; ошибки приостановки показываются пользователю |
| Binance private | Spot-активы и исполнения; USD-M баланс, позиции, исполнения, доходы и защитные ордера для проверки риска |
| Bybit | Снимки Unified account и выбранных рынков; область данных зависит от рынка и региона |
| MT5 local | Локальный терминал, счет, позиции и история сделок через Python-мост |
| MetaApi | Облачное чтение брокерского счета; отдельные токен, регион, состояние и условия сервиса |
| GoldAPI и FRED | Обзор металлов и экономических серий; различная частота и время наблюдения |
Данные поступают только с предусмотренных адаптерами адресов. Приватные Binance-запросы подписываются HMAC для официальных Spot и USD-M API. Выбор рынков проходит проверку доступа до сохранения. Неуспешный USD-M запрос не должен уничтожать удачный Spot-снимок.
Окно истории и ограничения пагинации являются частью качества результата. Неполная загрузка или ограничение ответа не превращается в полную выборку. Время снимка, покрытие периода и признаки обрезанной истории важны для статистики и дневной защиты.
Фоновая защита последовательно обновляет USD-M данные примерно раз в две минуты; при ограничении частоты применяется более длинная пауза. Для включенного дневного контроля снимок старше трех минут или история без покрытия начала дня считается недостаточным основанием для разрешения новых входных оповещений.
Система не способна получить несуществующие у провайдера данные. Ошибка сети, отсутствие прав, лимит тарифа и пустой торговый период должны сохранять разный смысл. В частности, недоступность API нельзя интерпретировать как отсутствие денег или позиций.
''', '''
| Source | Data and important limitation |
| Binance public Spot | Candles and public stream for analysis; not USD-M candles |
| Twelve Data | Forex candles with provider key and quotas; pause errors are shown to the user |
| Binance private | Spot assets and fills; USD-M balances, positions, fills, income and protective orders for risk checks |
| Bybit | Unified account and selected market snapshots; scope depends on market and region |
| MT5 local | Local terminal, account, positions and deal history through a Python bridge |
| MetaApi | Cloud broker account reading with separate token, region, state and service terms |
| GoldAPI and FRED | Metals and economic-series overview with different frequencies and observation times |
Adapters use their configured service hosts. Private Binance requests use HMAC signatures for official Spot and USD-M APIs. Selected markets are access-tested before saving. A failed USD-M request must not discard a successful Spot snapshot.
History windows and pagination limits are part of result quality. Incomplete retrieval or a truncated response is not a complete sample. Snapshot time, period coverage and truncation flags matter for statistics and daily protection.
Background protection refreshes USD-M sequentially at roughly two-minute intervals, with a longer pause after rate limiting. For enabled daily protection, a snapshot older than three minutes or history that does not cover the day’s start is insufficient to allow new entry alerts.
The system cannot retrieve data the provider does not supply. Network errors, missing permissions, plan limits and an empty trading period must keep distinct meanings. API unavailability cannot be interpreted as no funds or positions.
''')

section(REPORT, 'Алгоритмы распознавания и ICT 2', 'Recognition algorithms and ICT 2', '''
Анализ является программным распознаванием правил по свечам, а не обучением нейросети по изображению. Графические примеры и торговые термины преобразованы в формальные условия. Распознанный объект описывает цену и время; он не доказывает намерение крупного участника рынка.
## Структура и зоны
Поворотные экстремумы формируют структурные ориентиры. BOS относится к пробою структуры в рамках определяемого направления, CHoCH — к пробою против установленного направления. Равные экстремумы и внутренние уровни используются как кандидаты ликвидности.
OB строится по последней противоположной свече перед соответствующим импульсом или пробоем, с границами по ее диапазону. FVG определяется трехсвечным ценовым разрывом. IFVG появляется после закрытия через дальнюю границу ранее действовавшего FVG. Для актуальности важны сторона, границы, время возникновения и последующее нарушение зоны.
## Power of Three
Последовательность включает сжатие диапазона, вынос с возвратом и последующее направленное распределение. В базовой формализации накопление проверяет восемь свечей и ограничение ширины относительно среднего диапазона; распределение требует более сильного тела и выхода из диапазона. Срок поиска ограничен. Эти пороги — параметры конкретной реализации, а не универсальный закон рынка.
## ICT 2 по нескольким таймфреймам
Закрытые H4 и H1 должны дать согласованное направление. На M15 ищутся условия и действующая зона, включая последовательность Power of Three. На M5 проверяются касание, вынос, возврат и последующий структурный пробой. Нужная сессия должна быть разрешена; свежесть потоков проверяется отдельно.
ICT 1 остается самостоятельным анализатором с выбранной парой старшего и младшего таймфреймов. Переключение на ICT 2 не означает переименование прежнего режима и не отключает ICT 1.
## Входное подтверждение
Ступени подготовки не равны готовому сигналу. Для 3/3 учитывается причинный порядок событий и отдельные закрытые свечи. Вход, SL и TP должны соответствовать направлению. Историческая загрузка не должна повторно рассылать старые входы.
Если свечи устарели, зоны нарушены или направление старших таймфреймов не определено, корректное поведение — ожидание. Снижение требований ради частых сигналов меняло бы смысл стратегии. Числовая оценка анализа не является статистически откалиброванной вероятностью победы.
''', '''
Analysis is programmed candle-rule recognition, not neural-network training from a picture. Visual examples and trading terms are expressed as formal conditions. A detected object describes price and time; it does not prove a large participant’s intention.
## Structure and zones
Pivot extremes establish structural references. BOS refers to a structure break within the identified direction, while CHoCH breaks against an established direction. Equal extremes and internal levels provide candidate liquidity references.
An OB uses the last opposing candle before the relevant impulse or break, bounded by its range. An FVG is a three-candle price gap. An IFVG forms after a close through the far boundary of a previously active FVG. Side, boundaries, formation time and later invalidation determine relevance.
## Power of Three
The sequence includes range compression, a sweep with reclaim and subsequent directional distribution. The baseline accumulation rule examines eight candles and constrains width relative to average range; distribution requires a stronger body and a range breakout. The search has a bounded lifetime. These thresholds belong to this implementation, not a universal market law.
## Multi-timeframe ICT 2
Closed H4 and H1 candles must agree on direction. M15 supplies conditions and an active zone, including the Power of Three sequence. M5 checks the touch, sweep, reclaim and subsequent structure break. The required session must be enabled; feed freshness is checked separately.
ICT 1 remains a separate analyser using its selected higher/lower timeframe pair. Selecting ICT 2 does not merely rename the earlier mode or remove ICT 1.
## Entry confirmation
Preparation stages are not completed signals. A 3/3 entry requires causal ordering and distinct closed candles. Entry, SL and TP must fit the direction. Historical loading must not resend old entries.
Stale candles, invalidated zones or undetermined higher-timeframe direction correctly produce a waiting state. Relaxing requirements merely to generate frequent signals would change the strategy. A numerical analysis score is not a statistically calibrated win probability.
''')

section(REPORT, 'Финансовая модель и расчеты', 'Financial model and calculations', '''
## Баланс прибыль и оборот
Ручной баланс = начальный капитал + пополнения − выводы + сумма чистых результатов закрытых сделок. Оборот характеризует объем исполнений и не является доходом. Открытый результат не считается реализованной прибылью.
Для Binance USD-M чистый торговый результат = сумма REALIZED_PNL + сумма COMMISSION + сумма FUNDING_FEE, причем знаки берутся из записей источника. Переводы исключаются. Если комиссия уже включена в income, ее нельзя повторно вычитать из executions. Платеж funding может как уменьшить, так и увеличить результат.
Проп-выплата распределяет одну прибыль между трейдером и компанией. При капитале 5 000, прибыли 1 000 и доле 80% регистрируются 800 трейдеру и 200 компании, а счет после изъятия всей прибыли возвращается к 5 000. Период выплат управляет циклом учета, но не выполняет автоматический банковский перевод.
## Линейный USD M расчет
Обозначим депозит D, риск в процентах r, вход E, стоп S, цель T, объем q и плечо L. Денежный бюджет R = D × r / 100. Номинал N = q × E; ориентировочная начальная маржа M = N / L.
Без дополнительных резервов расчетный убыток у стопа равен q × |E − S| + q × E × fEntry + q × S × fExit, где ставки комиссий заданы долями единицы. Для Long валовая прибыль у цели q × (T − E); для Short q × (E − T). Из нее вычитаются комиссии и заданные резервы.
Допустимый объем ограничивается риском и доступной маржой, затем округляется вниз по quantity step. Минимальное количество и minimum notional проверяются после округления. Недопустимый минимум блокирует расчет входа, а не повышает риск автоматически.
Для Forex требуются расстояние в пунктах, стоимость пункта на лот и пересчет валюты. Эти параметры не выводятся надежно только из имени инструмента: спецификация брокера должна быть корректной.
## Что не моделируется точно
Ликвидационная цена, очередь исполнения, скачки цены, реальная глубина рынка и будущие funding-платежи не восстанавливаются полностью. Резервы расходов — оценка. Реальная сделка учитывается по фактическим исполнениям, а не по расчетному результату сигнала.
''', '''
## Balance profit and turnover
Manual balance = initial capital + deposits − withdrawals + total net closed-trade results. Turnover measures execution volume, not income. Open P&L is not realised profit.
Binance USD-M net trading results = signed REALIZED_PNL + COMMISSION + FUNDING_FEE records. Transfers are excluded. If commission is already included in income, it must not be deducted again from executions. Funding can either reduce or increase results.
A prop payout allocates one profit between trader and firm. With capital 5,000, profit 1,000 and an 80% share, 800 belongs to the trader and 200 to the firm; withdrawing all profit returns the account to 5,000. The interval controls an accounting cycle, not an automatic bank transfer.
## Linear USD M calculation
Let deposit be D, risk percentage r, entry E, stop S, target T, quantity q and leverage L. Cash budget R = D × r / 100. Notional N = q × E; estimated initial margin M = N / L.
Without additional reserves, modelled stop loss is q × |E − S| + q × E × fEntry + q × S × fExit, with fee rates expressed as fractions. Gross Long target profit is q × (T − E); Short profit is q × (E − T). Commissions and configured reserves are deducted.
Risk and available margin constrain quantity, which is then rounded down to quantity step. Minimum quantity and minimum notional are checked afterwards. An invalid minimum prevents a valid entry size rather than automatically increasing risk.
Forex sizing requires pip distance, pip value per lot and currency conversion. An instrument name alone does not reliably supply these values: broker contract specifications must be correct.
## What is not precisely modelled
Liquidation price, execution queue, price gaps, market depth and future funding payments are not fully reconstructed. Cost reserves are estimates. Actual trades use actual executions rather than the signal’s modelled result.
''')

section(REPORT, 'Контроль риска и жизненный цикл сигнала', 'Risk control and signal lifecycle', '''
Защита счетов связывает текущую торговую ситуацию с разрешением оповещений. По умолчанию дневные пределы выключены. Контроль включается отдельно для ручного счета или валюты Binance USD-M. При нарушении хотя бы одного активного ограничения новые входные уведомления приостанавливаются глобально, хотя анализ и архивирование продолжаются.
Дневной запрет фиксируется до следующего настроенного торгового дня и переживает перезапуск. Изменение числового лимита вверх не отменяет уже достигнутый запрет. Недостаточно свежие или неполные данные также закрывают допуск к новым входным оповещениям. Это управляет подсказками, а не внешней торговлей пользователя.
Для оценки открытого риска нужны позиции и защитные ордера. Полное покрытие проверяется по символу, направлению и стороне позиции. Поддерживаемый защитный STOP_MARKET должен покрывать позицию с подходящими reduce-only, hedge или close-all параметрами. Частичные, неподходящие или недоступные ордера не объявляются нулевым риском. Ручной SL не подтверждает наличие стопа у брокера.
Актуальность сигнала ограничена временем и ценой. Используется срок в три подтверждающие свечи, порог позднего входа в половину первоначального риска, нарушение стопа или зоны и касание цели. Устаревшее наблюдение может восстановиться после свежих данных, но окончательно завершенный сигнал не должен снова становиться новым входом.
Telegram может редактировать ранее отправленное сообщение, чтобы отразить изменившийся статус. Изменение конфигурации подключения не должно позволять обновлять произвольные чужие сообщения. Наблюдаемое касание цели не вносит автоматическую денежную прибыль в счет.
Фактическая статистика связывает сигнал с завершенным циклом исполнений. Для Binance USDT требуется согласованное направление, сбалансированные объемы, достаточная история и отсутствие повторного использования тех же записей. Funding выбирается как относящийся к циклу. Группы статистики разделяются по счету, валюте, стратегии, анализатору, провайдеру и таймфреймам.
''', '''
Account protection connects trading state to alert eligibility. Daily limits are disabled by default and enabled per manual account or Binance USD-M currency. A breach in any active limit pauses new entry alerts globally while analysis and archiving continue.
The daily restriction stays latched until the next configured trading day and survives restarting. Raising the numerical limit does not cancel an already triggered latch. Insufficiently fresh or incomplete data also prevents new entry alerts. This controls application guidance, not the user’s external trading.
Open-risk assessment requires positions and protective orders. Coverage is checked against symbol, direction and position side. A supported protective STOP_MARKET must cover the position with appropriate reduce-only, hedge or close-all parameters. Partial, unsuitable or unavailable orders are not declared zero risk. A manual SL does not verify a broker stop.
Signal validity is bounded by time and price. It uses a three-confirmation-candle lifetime, a late-entry threshold of half the original risk, stop or zone invalidation and target contact. A stale observation can recover with fresh data, but a terminal signal must not become a new entry again.
Telegram can edit a previously delivered message to reflect a changed status. Connection configuration changes must not allow arbitrary unrelated messages to be updated. Observing a target touch does not automatically credit cash profit to an account.
Actual statistics associate signals with completed execution cycles. Binance USDT requires consistent side, balanced quantities, sufficient history and no reuse of the same records. Funding is selected for the relevant cycle. Statistics remain grouped by account, currency, strategy, analyser, provider and timeframes.
''')

section(REPORT, 'Ассистент и внешние действия', 'Assistant and external actions', '''
ИИ-помощник получает ограниченный контекст приложения и выбранную модель. Локальный путь использует Ollama, распознавание речи — Whisper, озвучивание — системные голоса. Облачный путь зависит от выбранного провайдера, ключа и его условий. Основной алгоритм сигналов выполняется независимо от генеративной модели.
Распознанная речь сначала превращается в текст. Обращение по имени обрабатывается в активном сеансе, с остановкой при тайм-ауте или ошибке. Это не постоянно действующая системная служба. Разрешение микрофона необходимо на уровне приложения и Windows.
Действия имеют ограниченную схему: переход в поддерживаемый раздел, черновик дневного плана или заметка календаря. Перед записью пользователь подтверждает результат. Проверка формата препятствует исполнению произвольного текста как команды. Ответ модели не может создавать биржевые ордера, запускать произвольные системные команды или гарантировать правильность распознавания.
Граница передачи данных различается по режиму. Локальная модель обрабатывает запрос на компьютере; облачная получает отправленный ей запрос и контекст. Telegram получает текст разрешенных уведомлений. MetaApi получает брокерские учетные данные только в предусмотренном облачном сценарии с согласием. Это нужно учитывать при выборе режима и резервном копировании секретов.
''', '''
The AI assistant receives bounded application context and a selected model. The local path uses Ollama, speech recognition uses Whisper and speech output uses system voices. Cloud operation depends on the chosen provider, key and terms. Core signal logic runs independently of the generative model.
Speech becomes text before further processing. Name listening operates within an active session and stops on timeout or error. It is not a permanent system service. Microphone permission is required in both the application and Windows.
Actions have a limited schema: navigation to supported sections, a daily-plan draft or a calendar note. The user confirms before records are written. Format validation prevents arbitrary response text being executed as commands. A model answer cannot create exchange orders, run arbitrary system commands or guarantee transcription accuracy.
Data transmission boundaries vary by mode. Local models process requests on the computer; cloud models receive the submitted request and context. Telegram receives authorised notification text. MetaApi receives broker credentials only through the designated consent-based cloud workflow. These differences matter when selecting a mode and protecting backups.
''')

section(REPORT, 'Проверка качества и эксплуатационные ограничения', 'Quality validation and operating limitations', '''
Проект содержит модульные тесты, проверки доменных сценариев, проверки IPC и дымовые тесты собранного приложения. Команды разработчика включают npm test, npm run lint, npm run build, npm run test:smoke, npm run test:background и npm run test:packaged. Успешная проверка локальной логики не является доказательством доступности любого аккаунта у провайдера.
Приемку обновления следует связывать с конкретными сценариями: расчет объема на граничных значениях; повторная синхронизация без дублей; разделение валют; неполная история; отсутствие прав; устаревшие данные; запрещенный дневной вход; повторное получение старого сигнала; восстановление базы и вложений.
| Ограничение | Практическое следствие |
| Нет автоматического исполнения | Все ордера и закрытия выполняются отдельно в терминале |
| Локальное фоновое наблюдение | Сон, выключение и полный выход прекращают сигналы |
| Квоты внешних API | Нельзя обещать бесплатный неограниченный Forex-поток |
| Spot-свечи криптоанализа | Цена может отличаться от фьючерса; вход проверяется отдельно |
| Ограниченная история | Статистика относится к загруженному периоду и покрытию |
| Свечные приближения | Зоны и ликвидность не являются наблюдением всех реальных ордеров |
| Локальное распознавание речи | Возможны задержки и ошибки; записи проверяются пользователем |
| Проп-правила различаются | Локальный контроль не заменяет правила и кабинет компании |
| Установщик без подписи | Windows может блокировать запуск; необходима подписанная поставка |
Исторический тест использует причинный доступ к свечам и допущения исполнения, включая вход со следующей свечи и консервативное разрешение одновременного касания стопа и цели. Он не моделирует реальную очередь, все издержки или полноценно доказывает качество живого многошагового входа. Результаты теста и реальные сделки должны оставаться разными наборами данных.
''', '''
The project includes unit tests, domain scenario checks, IPC checks and packaged-application smoke tests. Developer commands include npm test, npm run lint, npm run build, npm run test:smoke, npm run test:background and npm run test:packaged. Passing local logic checks does not prove access to every provider account.
Release acceptance should cover specific scenarios: boundary sizing, repeated synchronisation without duplicates, currency separation, incomplete history, missing permissions, stale data, a latched daily restriction, repeated historical signals and restoration of database and attachments.
| Limitation | Practical consequence |
| No automated execution | Orders and closes occur separately in the trading terminal |
| Local background monitoring | Sleep, shutdown and full exit stop signals |
| External API quotas | Free unlimited Forex streaming cannot be promised |
| Spot candles for crypto analysis | Prices can differ from futures; verify the intended entry separately |
| Bounded history | Statistics describe the loaded period and coverage |
| Candle-based approximations | Zones and liquidity do not reveal all real orders |
| Local speech recognition | Delays and errors are possible; users review records |
| Different prop firm rules | Local checks do not replace firm rules and dashboards |
| Unsigned installer | Windows may block launch; a signed distribution is needed |
Historical testing uses causal candle access and execution assumptions, including next-candle entry and conservative handling when stop and target are touched together. It does not model real order queues, every cost or prove the quality of live multi-stage entry confirmation. Backtest outcomes and actual trades remain separate datasets.
''')

section(REPORT, 'Сопровождение и структура проекта', 'Maintenance and project structure', '''
## Рабочий цикл разработчика
Исходный проект требует Node.js не ниже указанной в package.json версии 22.16. После установки зависимостей npm run dev запускает режим разработки; npm run build компилирует renderer и главный процесс. Python-компоненты копируются в сборку отдельно. Разработческий профиль следует отделять от пользовательской базы.
npm run package:dir создает распакованный Windows-пакет. npm run package:win включает проверку наличия подписи, сборку NSIS и верификацию выпуска. Обход требования подписи не превращает локальный тестовый Setup в доверенный публичный выпуск. Подписанный выпуск требует доступного сертификата или настроенного сервиса подписания.
Логотип хранится отдельно в branding. PNG является исходным растровым изображением, ICO содержит размеры для Windows. После изменения логотипа нужно обновить ресурсы и пересобрать пакет; уже установленная копия не получает новую иконку автоматически. Старое закрепление Windows иногда нужно заменить ярлыком новой установки.
## Карта исходного кода
| Каталог | Ответственность |
| src | Интерфейс, страницы, состояния, переводы и визуализация |
| shared | Общие типы, схемы и доменные определения |
| electron | Главный процесс, база, IPC, адаптеры, анализ и мосты |
| scripts | Сборка, ресурсы, проверки и служебные операции |
| build-resources | Иконки и ресурсы упаковки |
| release | Результаты сборки установщика и распакованного приложения |
| docs | Руководства, отчет, источники генерации и история документации |
Выпуск следует сопровождать версией, контрольными суммами, описанием изменений и проверенным способом восстановления. Секреты и пользовательские базы не включаются в дистрибутив. При изменении формул, схемы данных или сигналов обновляются соответствующие тесты и документация.
Основание описания — package.json, electron-builder.cjs, модули electron и shared, интерфейс src и сценарии scripts версии 0.6.22. Официальные инструкции сервисов приведены в пользовательском руководстве. Авторские данные: Калдарбек Берик Муратулы; Kaldarbek Berik Muratuly; Қалдарбек Берік Мұратұлы.
''', '''
## Developer workflow
The source project requires at least Node.js 22.16 as specified in package.json. After installing dependencies, npm run dev starts development mode; npm run build compiles the renderer and main process. Python bridge components are copied into the build separately. Keep development profiles separate from the user database.
npm run package:dir creates an unpacked Windows application. npm run package:win checks signing prerequisites, builds NSIS and verifies the release. Bypassing a signing requirement does not make a local test installer a trusted public release. A signed release requires a certificate or configured signing service.
The logo is stored separately in branding. PNG is the raster source and ICO holds Windows icon sizes. Changing the logo requires resource regeneration and repackaging; an installed copy does not receive the new icon automatically. An old Windows pin may need replacing with the new installation shortcut.
## Source layout
| Directory | Responsibility |
| src | Interface, pages, state, translations and visualisation |
| shared | Shared types, schemas and domain definitions |
| electron | Main process, database, IPC, adapters, analysis and bridges |
| scripts | Build steps, resources, checks and maintenance operations |
| build-resources | Icons and packaging resources |
| release | Installer and unpacked application outputs |
| docs | Manuals, reports, generation sources and documentation history |
A release should include its version, checksums, change description and a verified recovery procedure. Secrets and user databases must not enter the distribution. Changes to formulas, data schema or signals require corresponding test and documentation updates.
The description is grounded in package.json, electron-builder.cjs, electron and shared modules, the src interface and scripts scenarios in version 0.6.22. Official service instructions are listed in the user manual. Author names: Kaldarbek Berik Muratuly; Калдарбек Берик Муратулы; Қалдарбек Берік Мұратұлы.
''')

section(MANUAL, 'Что делает TraderApp', 'What TraderApp does', '''
TraderApp помогает планировать сделки, вести отдельные счета, анализировать свечные графики и сравнивать сигналы с фактическими результатами. Основные данные журнала хранятся на компьютере. Котировки, биржевые счета, Telegram и облачные помощники требуют подключения к соответствующим сервисам.
Приложение не открывает и не закрывает сделки на Binance, Bybit или у брокера, не меняет плечо и не выводит деньги. Кнопки копирования, калькулятор и торговый план помогают подготовить решение; ордер пользователь размещает в терминале биржи или брокера.
Сигнал 3/3 означает выполнение запрограммированных условий. Он не гарантирует прибыль. Показатели стратегии описывают доступные данные, а не вероятность будущего результата.
## С чего начать
1. Установите приложение и выберите язык и тему.
2. Создайте один ручной счет либо подключите Binance только для чтения.
3. Проверьте валюту, баланс и время последней синхронизации.
4. Добавьте инструменты анализа, настройте сессии и звук.
5. Введите депозит и параметры риска; сравните рассчитанные цены с вашим торговым терминалом.
6. После сделки внесите фактический результат или синхронизируйте биржу, затем выполните разбор.
''', '''
TraderApp helps plan trades, maintain separate accounts, analyse candlestick charts and compare signals with actual results. Core journal data is stored on the computer. Quotes, exchange accounts, Telegram and cloud assistants require their respective services.
The application does not open or close trades on Binance, Bybit or a broker, change leverage or withdraw funds. Copy buttons, the calculator and trade plans help prepare a decision; the user places orders in the exchange or broker terminal.
A 3/3 signal means the programmed conditions were met. It does not guarantee profit. Strategy metrics describe available data, not the probability of a future outcome.
## Getting started
1. Install the application and choose a language and theme.
2. Create one manual account or connect Binance for read access.
3. Check the currency, balance and last synchronisation time.
4. Add analysis instruments and configure sessions and sound.
5. Enter the deposit and risk settings; compare calculated prices with your trading terminal.
6. After trading, record the actual result or synchronise the exchange, then review the trade.
''')

section(MANUAL, 'Установка обновление и запуск', 'Installation updates and launch', '''
## Установка Windows
Сборка предназначена для Windows x64. Для установленной программы не нужны Node.js, npm или исходный код. Интернет необходим для онлайн-функций; Python, MetaTrader 5 и Ollama устанавливаются отдельно только для выбранных дополнительных функций. Быстродействие локального ИИ зависит от оборудования и размера модели.
1. Получите файл TraderApp-0.6.22-x64-Setup.exe из доверенной поставки проекта. Полная папка исходников для установки не нужна.
2. Если приложение уже работает, завершите его через значок в области уведомлений Windows. Закрытие окна крестиком может лишь скрыть его.
3. Откройте Setup, выберите каталог установки и завершите мастер. Установка рассчитана на текущего пользователя.
4. Запустите TraderApp через ярлык рабочего стола или меню «Пуск». Автоматического запуска после окончания мастера может не быть.
5. Проверьте, что открывается интерфейс TraderApp, а не стартовая страница Electron.
## Если Windows блокирует файл
Текущий проверенный установщик 0.6.22 не имеет цифровой подписи издателя. Проверка SHA256 позволяет сравнить файл с контрольной суммой поставки, но не заменяет подпись. Smart App Control может заблокировать такой файл даже для администратора. Запуск от имени администратора не устраняет эту причину. Для распространения без такого барьера нужен корректно подписанный выпуск и доверие Windows к издателю. Не отключайте защиту системы ради установки неизвестного файла.
Если сообщение отличается, запишите точный текст. Блокировка издателя, повреждение загрузки и ошибка самого мастера установки требуют разных действий.
## Обновление
Сначала выполните резервное копирование из раздела обслуживания, затем полностью завершите TraderApp и установите новую проверенную версию. Автообновление не реализовано. Обычное удаление приложения не удаляет пользовательскую базу; сохранность резервной копии все равно проверяйте отдельно. Не открывайте обновленную базу старой версией без совместимой копии.
''', '''
## Windows installation
The package targets Windows x64. The installed application does not require Node.js, npm or source code. Online features require internet access; Python, MetaTrader 5 and Ollama are separate prerequisites only for selected optional features. Local AI performance depends on hardware and model size.
1. Obtain TraderApp-0.6.22-x64-Setup.exe from a trusted project distribution. The full source folder is not required.
2. If the application is running, quit it from the Windows notification area. Closing its window may only hide it.
3. Open Setup, choose the installation folder and complete the wizard. Installation is intended for the current user.
4. Launch TraderApp from its desktop or Start menu shortcut. The installer may not launch it automatically when finished.
5. Confirm that the TraderApp interface opens rather than the Electron welcome screen.
## When Windows blocks the file
The verified 0.6.22 installer has no publisher digital signature. SHA256 can compare a file with the supplied checksum, but is not a substitute for signing. Smart App Control may block this file even for an administrator. Running it as administrator does not resolve that cause. Distribution with fewer such barriers requires a correctly signed release and Windows publisher trust. Do not disable system protection to install an unknown file.
Record the exact message if it differs. Publisher blocking, a damaged download and installer errors require different remedies.
## Updating
First create the backup described in the maintenance section, then quit TraderApp completely and install the new verified version. Automatic updating is not implemented. Normal uninstallation retains the user database; verify your backup independently. Do not open an upgraded database with an older release without a compatible copy.
''')

section(MANUAL, 'Навигация и общие настройки', 'Navigation and general settings', '''
Основная панель находится внизу окна. Наведите мышь на значок, чтобы увидеть название. После выбора группы вверху содержимого появляются только ее внутренние вкладки. Настройки открываются отдельным значком.
| Группа | Вкладки и назначение |
| Обзор | Обзор результатов, счета, защита счетов |
| Рынки | Анализ сигналов, график, обзор рынков |
| Планирование | Дневной план, стратегии, калькулятор |
| Разбор | Журнал, календарь, архив сделок |
Верхняя панель задает счет и период. Проверяйте фильтр перед сравнением статистики. Счета, валюты и источники должны оставаться различимыми: USD и USDT автоматически не складываются в одну валюту. Баланс кошелька, реализованный P&L и оборот — разные величины.
В настройках выберите русский, английский или казахский язык; ночную, дневную или системную тему. В настройках сессий задайте смещение UTC и нужные торговые интервалы. Фиксированное смещение не переключается автоматически на летнее время. Часовой пояс сессий и время сброса проп-компании могут отличаться.
Иконки информации открывают пояснения; иконки архива и звука открывают соответствующие панели. Копирование цены входа, SL или TP переносит значение в буфер обмена, но не создает ордер.
''', '''
The main navigation dock is at the bottom of the window. Hover over an icon to see its name. Selecting a group shows only that group’s section tabs above the content. Settings has its own icon.
| Group | Tabs and purpose |
| Overview | Results dashboard, accounts, account protection |
| Markets | Signal analysis, chart, market overview |
| Planning | Daily plan, strategies, calculator |
| Review | Journal, calendar, trade archive |
The top bar selects the account and period. Check these filters before comparing statistics. Accounts, currencies and sources remain distinct: USD and USDT are not automatically added as one currency. Wallet balance, realised P&L and turnover are different measures.
Settings offers Russian, English or Kazakh and night, day or system themes. Session settings control the UTC offset and trading intervals. A fixed offset does not adjust automatically for daylight saving. The session timezone may differ from a prop firm’s reset time.
Information icons open explanations; archive and sound icons open their respective panels. Copying entry, SL or TP puts the value on the clipboard without creating an order.
''')

section(MANUAL, 'Ручные счета и учет сделок', 'Manual accounts and trade records', '''
## Создание счета
1. Откройте «Обзор → Счета», выберите добавление ручного счета.
2. Введите название, брокера, тип реальный или демо, валюту и начальный депозит.
3. Сохраните счет и выберите его в фильтре. Каждый счет имеет собственные движения и статистику.
Пополнения и выводы записывайте отдельными денежными операциями. Они меняют баланс, но не являются торговой прибылью. После появления операций изменение валюты ограничено, чтобы не переименовать уже записанные суммы в другую валюту.
## Открытая сделка
Выберите нужный счет и инструмент, направление, время открытия, вход, объем и параметры контракта. Запишите SL и TP. Если вход сделан по сигналу, выберите соответствующий сигнал 3/3 из архива. Вручную введенный стоп — запись в журнале, а не установленный на бирже стоп-ордер.
## Закрытие сделки
Введите фактические время и цену выхода, комиссию, дополнительные расходы и своп с правильным знаком. Проверьте валюту и коэффициент пересчета. Закрытая сделка влияет на реализованный P&L и баланс; открытая сделка не должна изображаться как уже заработанные деньги.
Баланс ручного счета = начальный депозит + пополнения − выводы + чистый результат закрытых сделок. Перед сохранением проверьте объем, размер контракта и стоимость тика или пункта: неверная спецификация инструмента меняет расчет прибыли.
Изменение сделки пересчитывает показатели. Удаление счета удаляет связанные записи после подтверждения. Для сохранения истории сначала создайте резервную копию. Скрытие сделки из архива и удаление целого счета имеют разный эффект.
''', '''
## Creating an account
1. Open Overview → Accounts and choose a manual account.
2. Enter its name, broker, real or demo type, currency and initial deposit.
3. Save it and select it in the filter. Each account has separate transactions and statistics.
Record deposits and withdrawals as cash movements. They change balance but are not trading profit. Currency changes are restricted after transactions exist so that recorded amounts cannot simply be relabelled in another currency.
## Recording an open trade
Choose the account and instrument, direction, opening time, entry, quantity and contract specifications. Record SL and TP. If the trade follows a signal, select the corresponding archived 3/3 signal. A manually recorded stop is a journal entry, not a stop order placed on the exchange.
## Closing a trade
Enter actual exit time and price, commission, other costs and swap with the correct sign. Check the currency and conversion factor. A closed trade contributes to realised P&L and balance; an open trade must not appear as money already earned.
Manual account balance = initial deposit + deposits − withdrawals + net result of closed trades. Check quantity, contract size and tick or pip value before saving: incorrect instrument specifications change the profit calculation.
Editing a trade recalculates metrics. Deleting an account removes its related records after confirmation. Back up first to preserve history. Hiding a trade from the archive and deleting an entire account have different effects.
''')

section(MANUAL, 'Проп счета и выплаты', 'Prop accounts and payouts', '''
При создании проп-счета укажите компанию, этап, начальный капитал и правила. Настраиваются период выплат в днях, доля трейдера, дневной и общий предел убытка, статическая или плавающая просадка, база дневного лимита, цель прибыли, максимальный риск, минимальные торговые дни, смещение UTC и час сброса. Дополнительные условия компании внесите в примечания.
1. Перепишите числовые ограничения из договора компании. Проценты и денежные суммы не взаимозаменяемы.
2. Проверьте, от какого капитала считается дневной лимит и как компания определяет просадку.
3. Ведите все сделки этого счета и проверяйте статус правил до новой сделки.
4. Когда выплата действительно доступна и выполнены условия, зарегистрируйте выплату в приложении.
Пример: начальный счет 5 000 USD, прибыль 1 000 USD, период 14 дней, доля трейдера 80%. При выплате всей прибыли баланс уменьшается на 1 000 USD и возвращается к 5 000 USD. Доля трейдера — 800 USD, компании — 200 USD. Эти суммы относятся к распределению одной прибыли, а не к дополнительному убытку от сделки.
История циклов и выплат сохраняется. Наступление 14-го дня само по себе не выводит деньги и не стирает сделки. Запись выплаты не переводит средства у брокера. Незакрытые позиции и невыполненные условия могут препятствовать регистрации выплаты.
Произвольный текст условий не превращается в автоматический контроль. Если компания использует особый учет внутридневной equity, новостные запреты или специальные правила consistency, сопоставляйте их с кабинетом компании: локальная история не воспроизводит все фирменные ограничения.
''', '''
When creating a prop account, enter the firm, phase, initial capital and rules. Settings include payout interval in days, trader share, daily and total loss limits, static or trailing drawdown, daily limit basis, profit target, maximum risk, minimum trading days, UTC offset and reset hour. Record additional firm conditions in notes.
1. Copy numerical limits from the firm’s agreement. Percentages and cash amounts are not interchangeable.
2. Check which capital basis defines daily loss and how the firm measures drawdown.
3. Record all trades for this account and review rule status before another trade.
4. Register a payout when it is actually available and the conditions are satisfied.
Example: initial account 5,000 USD, profit 1,000 USD, a 14-day interval and an 80% trader share. Paying out all profit reduces the balance by 1,000 USD to 5,000 USD. The trader receives 800 USD and the firm 200 USD. These are allocations of the same profit, not an additional trading loss.
Cycle and payout history remains available. Reaching day 14 alone neither withdraws money nor erases trades. Recording a payout does not transfer broker funds. Open positions and unmet conditions may prevent registering a payout.
Free-text rules do not become automatic checks. If a firm uses special intraday equity accounting, news restrictions or consistency rules, compare them with the firm’s dashboard: local history cannot reproduce every firm-specific condition.
''')

section(MANUAL, 'Подключение Binance Spot и USD M Futures', 'Connecting Binance Spot and USD M Futures', '''
## Подготовка ключа
В Binance откройте управление API и создайте системный HMAC-ключ. Сохраните API key и secret в защищенном месте. Секрет может отображаться только при создании. Для TraderApp нужен доступ к данным счета; торговля и вывод средств не нужны. Приложение проверяет разрешения и отклоняет ключи с опасными торговыми или платежными правами. Не включайте «Включить фьючерсы» как разрешение торговли ради отображения баланса.
USD-M счет должен существовать на Binance, а ключ должен иметь доступ к его данным. Если ключ создан до активации фьючерсного счета, может понадобиться новый ключ. Ограничение по IP должно соответствовать публичному IP компьютера. Portfolio Margin не является поддерживаемой заменой обычного USD-M подключения.
## Настройка в TraderApp
1. Откройте «Счета → Добавить → Binance» и задайте понятное имя.
2. Вставьте API key и API secret только в поля приложения.
3. Введите пары для Spot через запятую, например BTCUSDT,ETHUSDT. Не вводите отдельное USDT или точку вместо запятой.
4. Отметьте Spot и USD-M Futures; один рынок можно подключить отдельно.
5. Задайте окно истории от 1 до 90 дней и нажмите Test connection.
6. После подтверждения доступа к нужным рынкам нажмите Save connection. Если меняете рынки после проверки, выполните проверку снова.
7. Дождитесь синхронизации. Проверьте время снимка, валюты баланса, открытые позиции и состояние загрузки истории.
## Что отображается
Spot показывает активы и исполнения. USD-M показывает баланс кошелька, equity, позиции с направлением, объемом, входом, mark price и нереализованным P&L, исполнения, реализованный результат, комиссии и funding. Нулевые и ненулевые активы не должны восприниматься как единый баланс в USDT.
Чистый результат USD-M строится из REALIZED_PNL, COMMISSION и FUNDING_FEE с их знаками. Переводы между кошельками исключаются из торговой прибыли. Стоимость Spot-продаж сама по себе не является прибылью без себестоимости покупки.
При ошибке USD-M успешно полученные Spot-данные сохраняются. Старый снимок или неполная история не равны нулевому балансу. Обновление ключа существующего подключения предпочтительнее создания дубликата того же счета.
''', '''
## Preparing a key
In Binance API Management, create a system-generated HMAC key. Store the API key and secret securely. The secret may only be shown at creation. TraderApp requires account-data access; trading and withdrawal permissions are unnecessary. The application checks permissions and rejects keys with unsafe trading or payment capabilities. Do not enable the futures trading permission merely to display balances.
The Binance USD-M account must exist and the key must have access to its data. A key created before futures activation may need replacing. Any IP restriction must match the computer’s public IP. Portfolio Margin is not a supported substitute for a standard USD-M connection.
## TraderApp setup
1. Open Accounts → Add → Binance and enter a recognisable name.
2. Paste the API key and secret only into the application fields.
3. Enter Spot pairs separated by commas, for example BTCUSDT,ETHUSDT. Do not enter USDT alone or use a full stop as the separator.
4. Select Spot and USD-M Futures; either market can also be connected separately.
5. Set a history window from 1 to 90 days and click Test connection.
6. After access to the selected markets is verified, click Save connection. Test again if you change the market selection.
7. Wait for synchronisation. Check the snapshot time, balance currencies, open positions and history coverage.
## Available data
Spot shows assets and fills. USD-M shows wallet balance, equity, positions with side, quantity, entry, mark price and unrealised P&L, fills, realised results, commissions and funding. Zero and nonzero assets are not a single combined USDT balance.
Net USD-M results use signed REALIZED_PNL, COMMISSION and FUNDING_FEE records. Wallet transfers are excluded from trading profit. Spot sale proceeds alone are not profit without purchase cost basis.
If USD-M fails, successfully retrieved Spot data remains available. An old snapshot or incomplete history is not a zero balance. Updating an existing connection’s key is preferable to duplicating the same account.
''')

section(MANUAL, 'Другие способы подключения и импорта', 'Other connections and imports', '''
## Bybit
Добавьте Bybit, выберите правильный регион, вставьте ключ только для чтения и отметьте нужные рынки. Проверьте соединение и сохраните его. Поддерживаются снимки Unified account и данные выбранных spot, linear или inverse рынков. Сверяйте валюту, заемные средства и сторону hedge-позиции. Наличие исполнений не означает автоматически рассчитанный полный цикл закрытой сделки.
## Локальный MetaTrader 5
Установите 64-разрядный терминал MT5 и 64-разрядный Python с пакетом MetaTrader5. В подключении укажите номер счета, точное имя сервера, инвесторский пароль и при необходимости путь к terminal64.exe. Проверьте соединение, сверив владельца и номер счета, затем сохраните. Подключение может переключить активный счет терминала.
Используйте инвесторский доступ для просмотра. Интервал синхронизации 0 отключает автоматическое обновление; положительный интервал задается в минутах. Разрыв подключения удаляет сохраненные учетные данные, но оставляет импортированную историю. Частичные закрытия учитываются отдельно и не должны дублироваться при повторной синхронизации.
## MetaApi
Для существующего облачного счета укажите токен MetaApi, идентификатор счета и регион. Счет должен быть развернут и подключен. Для входа через облачный шлюз сначала настройте токен и регион шлюза, затем введите брокерский логин, сервер и пароль. Подтверждение согласия разрешает передать эти данные облачному сервису и при необходимости подготовить облачный терминал. Провайдер может взимать плату.
Если создание еще выполняется, дождитесь результата того же запроса: не создавайте повторные подключения подряд. Облачный способ не требует локального терминала и Python, но зависит от MetaApi и состояния брокера.
## Выписка MT4 или MT5
1. Экспортируйте историю из терминала в HTML или CSV.
2. В импорте выберите файл размером до 10 MiB, счет, валюту и смещение времени сервера.
3. Изучите предварительный просмотр: распознанные закрытые сделки, пропуски, дубликаты и конфликты.
4. Подтвердите импорт в течение срока предварительного просмотра; после изменения файла создайте новый просмотр.
Импорт распознает поддерживаемые русские и английские заголовки. Он не превращает пополнения и плавающую прибыль в закрытые сделки. Неоднозначные либо неполные циклы могут быть отклонены. Повторный импорт известных идентификаторов не должен удваивать результат.
''', '''
## Bybit
Add Bybit, select the correct region, enter a read-only key and select markets. Test and save the connection. Unified account snapshots and selected spot, linear or inverse market data are supported. Check currency, borrowed amounts and hedge position side. Having fills does not automatically mean a complete closed position cycle has been reconstructed.
## Local MetaTrader 5
Install the 64-bit MT5 terminal and 64-bit Python with the MetaTrader5 package. Enter the account login, exact server name, investor password and, if needed, the terminal64.exe path. Test the connection, verify the account identity and save it. Connecting may change the terminal’s active account.
Use investor access for viewing. A synchronisation interval of 0 disables automatic refresh; positive intervals are in minutes. Disconnecting removes saved credentials while retaining imported history. Partial closes are recorded separately and should not be duplicated by subsequent synchronisation.
## MetaApi
For an existing cloud account, supply the MetaApi token, account ID and region. The account must be deployed and connected. For cloud gateway login, first configure the gateway token and region, then enter the broker login, server and password. Consent authorises transmission to the cloud service and preparation of a cloud terminal when needed. The provider may charge for this service.
If provisioning is pending, wait for that request to resolve rather than repeatedly creating connections. Cloud access does not require a local terminal or Python, but depends on MetaApi and the broker’s state.
## MT4 or MT5 statement
1. Export terminal history as HTML or CSV.
2. In import, select a file up to 10 MiB, the account, currency and server-time offset.
3. Review recognised closed trades, skipped rows, duplicates and conflicts.
4. Confirm before the preview expires; create a new preview after changing the file.
Supported Russian and English column headings are recognised. Deposits and floating profit are not converted into closed trades. Ambiguous or incomplete cycles may be rejected. Importing known IDs again should not double the results.
''')

section(MANUAL, 'Рыночные данные и графики', 'Market data and charts', '''
## Криптовалюты и Forex
Криптовалютные свечи анализа поступают с публичного Binance Spot без приватного ключа. Подключение личного USD-M счета не меняет эти свечи на фьючерсный поток. Перед сделкой на USD-M сравните цену сигнала с реальной фьючерсной ценой; при расчете риска можно исправить вход и стоп.
Для Forex откройте настройки источника и введите ключ Twelve Data. После сохранения добавьте EURUSD, GBPUSD, XAUUSD или другой поддерживаемый инструмент. Лимиты принадлежат тарифу провайдера. При исчерпании дневной квоты запросы приостанавливаются до сброса; 00:00 UTC соответствует 05:00 при UTC+5. Перезапуск приложения не создает новую квоту.
В анализе можно держать до четырех криптовалютных и четырех Forex-карточек. Добавление нескольких таймфреймов увеличивает расход запросов. При ошибке изучите подробности и время последней свечи. Не считайте старый анализ новым подтверждением.
## График
Откройте «Рынки → График», выберите источник, инструмент и таймфрейм. Доступны M1, M5, M15, H1, H4 и D1, а также компоновки из одного, двух или четырех графиков. Линии, тренды, прямоугольники, текст и Fibonacci используются для разметки. Сохраненная разметка привязана к источнику и инструменту.
Линии сделки на графике отображают данные журнала. Перетаскивание или изменение записи не размещает брокерский ордер. Цветные сессии зависят от настроенного времени.
## Обзор рынков
Вкладка рынков включает криптовалюты Binance, металлы GoldAPI и серии FRED для энергии и отдельных валютных пар. Частота различается: дневная экономическая серия не является минутной ценой для входа. Смотрите источник, дату наблюдения и тип истории. Forex-свечи анализа Twelve Data и макросерии FRED — разные данные.
''', '''
## Crypto and Forex
Analysis crypto candles come from public Binance Spot without a private key. Connecting a personal USD-M account does not switch these candles to a futures feed. Before a USD-M trade, compare the signal with the actual futures price; entry and stop can be corrected in the risk calculator.
For Forex, open source settings and enter a Twelve Data key. After saving, add EURUSD, GBPUSD, XAUUSD or another supported instrument. Limits belong to the provider plan. Requests pause when the daily quota is exhausted; 00:00 UTC is 05:00 at UTC+5. Restarting the application does not create a new quota.
Analysis supports up to four crypto and four Forex cards. Multiple timeframes increase request usage. When an error occurs, inspect details and the latest candle time. Do not treat old analysis as new confirmation.
## Chart
Open Markets → Chart and select a provider, instrument and timeframe. M1, M5, M15, H1, H4 and D1 are available, with one, two or four chart panes. Lines, trends, rectangles, text and Fibonacci tools support annotation. Saved drawings belong to the provider and instrument.
Trade lines display journal data. Moving or editing a record does not place a broker order. Session shading depends on the configured time settings.
## Market overview
The market tab includes Binance crypto, GoldAPI metals and FRED series for energy and selected exchange rates. Frequencies differ: a daily economic series is not a minute-level entry price. Check source, observation date and history type. Twelve Data Forex analysis candles and FRED macro series are separate data products.
''')

section(MANUAL, 'Анализ ICT и подтвержденные сигналы', 'ICT analysis and confirmed signals', '''
## Чтение карточки
Карточка показывает инструмент, источник, пару таймфреймов, подключение и состояние анализа. В подробностях изучите направление, зоны, найденные структуры, условия и цены. До готового входа отображается ожидание; это не приказ покупать или продавать.
SNR, SMC, ICT 1 и ICT 2 применяют собственные правила. Пользовательская стратегия с чек-листом не становится новым автоматическим анализатором без отдельной реализации.
| Модель | Последовательность |
| ICT 1 | Зона выбранного старшего таймфрейма и подтверждение выбранного младшего; типовой режим M15 → M1 |
| ICT 2 | Согласованное направление H4 и H1 → зона и условия на M15 → подтверждение на M5 |
ICT 2 не дает вход только потому, что на M5 появилась подходящая свеча. Если H4 и H1 нейтральны или противоречат друг другу, зона отсутствует, данные устарели либо нужная сессия выключена, полноценное подтверждение не формируется.
## Когда появляется 3/3
Общая последовательность включает известную зону, касание, последующее снятие локальной ликвидности и возврат, затем подтверждающий структурный пробой закрытой свечой младшего таймфрейма. Значимые этапы должны происходить в нужном порядке, а цены входа, стопа и цели — быть допустимыми. Одна незакрытая свеча не заменяет всю последовательность.
Только новый подтвержденный вход 3/3 может вызвать звук, уведомление Windows или Telegram. Этапы 1/3 и 2/3, старые архивные записи и анализ без свежих данных не должны отправляться как новые входы. Защита счетов может дополнительно приостановить оповещения.
## Как трактовать разметку
OB — определяемый по свечам ордер-блок; FVG — трехсвечный разрыв; IFVG — ранее сформированный FVG, инвертированный закрытием через противоположную границу. BOS обозначает структурный пробой, CHoCH — смену прежнего структурного направления. Ликвидность выводится из экстремумов и равных максимумов или минимумов, а не из реального списка чужих стопов.
Power of Three описывает накопление, манипуляцию и распределение по заданным свечным условиям. Оценки и названия не доказывают действия конкретных участников рынка. Полные технические правила и ограничения приведены в отдельном отчете.
''', '''
## Reading a card
A card shows the instrument, source, timeframe pair, connection and analysis state. Inspect details for direction, zones, structures, conditions and prices. A waiting state before entry confirmation is not an instruction to buy or sell.
SNR, SMC, ICT 1 and ICT 2 have separate rules. A custom checklist strategy does not become a new automatic analyser without an implementation.
| Model | Sequence |
| ICT 1 | A zone on the selected higher timeframe and confirmation on the selected lower timeframe; a typical setting is M15 → M1 |
| ICT 2 | Agreed H4 and H1 direction → M15 zone and conditions → M5 confirmation |
ICT 2 does not confirm entry merely because a suitable M5 candle appears. Neutral or conflicting H4/H1 direction, a missing zone, stale data or a disabled required session prevents full confirmation.
## When 3/3 appears
The overall sequence requires a known zone, a touch, a subsequent local liquidity sweep and reclaim, then a confirming structure break on a closed lower-timeframe candle. Relevant stages must occur in order, and entry, stop and target prices must be valid. One unfinished candle cannot replace the sequence.
Only a new confirmed 3/3 entry may produce sound, a Windows notification or a Telegram message. Stages 1/3 and 2/3, old archive records and analysis without fresh data must not be sent as new entries. Account protection may additionally pause alerts.
## Interpreting chart annotations
OB is a candle-derived order block; FVG is a three-candle gap; IFVG is an earlier FVG inverted by a close through its opposite boundary. BOS indicates a structure break and CHoCH a change against the previous structural direction. Liquidity is inferred from pivots and equal highs or lows, not a real list of other traders’ stops.
Power of Three describes accumulation, manipulation and distribution using defined candle conditions. Scores and labels do not prove the actions of specific market participants. Detailed technical rules and limitations are provided in the separate report.
''')

section(MANUAL, 'Архив сигналов звук и Telegram', 'Signal archive sound and Telegram', '''
## Звук и фоновые уведомления
В анализе откройте значок звука. Включите нужные оповещения, настройте громкость, проверьте звук и уведомление Windows. Разрешите уведомления TraderApp в Windows и проверьте системную громкость. Нажатие уведомления должно открыть анализ.
Закрытие окна оставляет программу в области уведомлений, если фоновое наблюдение активно. Для получения сигналов компьютер должен быть включен, не спать, иметь интернет, а TraderApp должен продолжать работать. Полный выход, выключение или сон прекращают наблюдение; это не серверный сервис 24/7.
## Подключение канала
1. В Telegram откройте официальный @BotFather, создайте бота командой /newbot и сохраните токен.
2. Добавьте бота администратором своего канала и разрешите публикацию сообщений. Права управления другими администраторами не нужны для отправки сигналов.
3. В TraderApp откройте значок Telegram, вставьте токен и канал. Для публичного канала используйте @имяканала, например @ber1ktrading; для закрытого — числовой ID вида -100… без символа @.
4. Выберите язык, включите отправку подтвержденных сигналов и нажмите «Тексеру және сақтау» или соответствующую кнопку проверки и сохранения.
5. Убедитесь, что подключение включено. Проверка доступа не означает, что настоящий торговый сигнал уже отправлен.
## ID закрытого канала
После добавления бота опубликуйте новое сообщение в канале. Через официальный метод Telegram Bot API getUpdates можно прочитать channel_post.chat.id. Передавайте токен только в собственном локальном инструменте и на api.telegram.org; не публикуйте ссылку с токеном и не отправляйте его сторонним ботам. Если другой сервис уже использует webhook, getUpdates одновременно не работает. Если обновление уже забрано другим обработчиком, создайте новое сообщение и проверьте конфигурацию бота.
Ссылка вида t.me/имя/213 содержит имя канала и номер сообщения; 213 не является ID канала. Ошибка «Канал не найден» требует проверить имя, наличие бота именно в этом канале и правильность токена. Если токен раскрыт, перевыпустите его в BotFather и обновите подключение.
Архив сохраняет подтвержденные сигналы и их условия. Статусы актуальности могут изменяться после движения цены. Обновление Telegram-сообщения о статусе относится к ранее отправленному сигналу, а не к новой сделке или доказанной прибыли.
''', '''
## Sound and background alerts
Open the sound icon in Analysis. Enable the required alerts, set volume and test sound and Windows notifications. Allow TraderApp notifications in Windows and check system volume. Clicking a notification should open Analysis.
Closing the window leaves the application in the notification area when background monitoring is active. To receive signals, the computer must be on, awake and connected, with TraderApp running. Full exit, shutdown or sleep stops monitoring; this is not a 24/7 server service.
## Connecting a channel
1. Open the official @BotFather in Telegram, create a bot with /newbot and retain its token.
2. Add the bot as a channel administrator with permission to post messages. Managing other administrators is unnecessary for signal delivery.
3. Open the Telegram icon in TraderApp and enter token and channel. For a public channel use @channelname, such as @ber1ktrading; for a private channel use a numeric -100… ID without @.
4. Select a language, enable confirmed signals and click the test-and-save button.
5. Check that the connection is enabled. Verifying access does not mean a real trading signal has already been sent.
## Private channel ID
After adding the bot, publish a new channel post. The official Telegram Bot API getUpdates method can return channel_post.chat.id. Use the token only in your own local tool and with api.telegram.org; do not publish token-bearing links or give it to third-party bots. getUpdates cannot operate while another service has an active webhook. If another consumer already retrieved the update, publish a new message and check the bot configuration.
A t.me/name/213 link contains a channel name and message number; 213 is not the channel ID. “Channel not found” requires checking the name, membership of this particular bot and the token. Revoke an exposed token in BotFather and update the connection.
The archive retains confirmed signals and their conditions. Validity can change as price moves. A Telegram status edit updates a previously delivered signal; it is not a new trade or evidence of realised profit.
''')

section(MANUAL, 'Калькулятор объема и риска', 'Position sizing and risk calculator', '''
Откройте «Планирование → Калькулятор». Для Forex и контрактных инструментов используйте расчет лота с корректной спецификацией. Для линейного Binance USD-M выберите соответствующий режим либо откройте калькулятор из сигнала Binance с котировкой в USDT.
1. Введите депозит и допустимый риск в процентах. Риск в деньгах равен депозиту, умноженному на процент и деленному на 100.
2. Выберите Long или Short, укажите вход, стоп и цель. Для Long стоп ниже входа, цель выше; для Short наоборот.
3. Укажите плечо, ставки комиссии входа и выхода, резерв проскальзывания и funding.
4. Введите доступную маржу, шаг количества, минимальное количество и минимальную стоимость ордера из спецификации биржи.
5. Проверьте количество, номинал, начальную маржу, убыток по стопу и прибыль по цели после расходов. Перед переносом в терминал обновите цены и биржевые ограничения.
Объем округляется вниз по шагу, чтобы расчетный риск не превышал бюджет. Если минимальный ордер не помещается в риск или маржу, корректный результат — отсутствие допустимого объема. Калькулятор не должен увеличивать позицию до минимума ценой нарушения риска.
Плечо меняет требуемую маржу, но не уменьшает убыток заданного объема при том же стопе. Комиссии начисляются на номинал, а не только на маржу. Цена ликвидации не рассчитывается; возможная маржинальная опасность показывается отдельно.
## Проверяемый пример
Для примера, а не рекомендации: депозит 20 USDT, риск 1% = 0,20 USDT, вход 100, стоп 99,5, цель 101,3, плечо 20, комиссии входа и выхода по 0,05%, проскальзывание и funding 0, шаг 0,01, минимальный номинал 5 USDT.
Количество 0,33 дает номинал 33 USDT и начальную маржу 1,65 USDT. Потеря до стопа 0,165 плюс комиссии 0,0329175 дает 0,1979175 USDT. Чистая прибыль у цели составляет 0,3957855 USDT. Изменение комиссии или цены требует нового расчета.
Фактическое исполнение стопа может отличаться от расчетной цены. После сделки в журнал заносится реальная комиссия и результат, а не предварительная оценка калькулятора.
''', '''
Open Planning → Calculator. Use the lot calculator with correct contract specifications for Forex and contract instruments. For linear Binance USD-M, select that mode or open the calculator from a Binance signal quoted in USDT.
1. Enter deposit and risk percentage. Cash risk equals deposit multiplied by the percentage and divided by 100.
2. Choose Long or Short and enter entry, stop and target. A Long stop is below entry and target above it; Short is the reverse.
3. Enter leverage, entry and exit fee rates, slippage reserve and funding reserve.
4. Enter available margin, quantity step, minimum quantity and minimum notional from exchange specifications.
5. Check quantity, notional, initial margin, net stop loss and net target profit. Refresh prices and exchange filters before transferring values to the trading terminal.
Quantity is rounded down to the step so modelled risk stays within budget. If the minimum order cannot fit the risk or margin budget, no valid quantity is the correct result. The calculator must not increase a position to the minimum by violating risk.
Leverage changes required margin, not the stop loss for the same position size. Fees apply to notional, not only margin. Liquidation price is not calculated; potential margin danger is flagged separately.
## Reproducible example
An example, not a recommendation: deposit 20 USDT, risk 1% = 0.20 USDT, entry 100, stop 99.5, target 101.3, leverage 20, entry and exit fees each 0.05%, zero slippage and funding, step 0.01 and minimum notional 5 USDT.
Quantity 0.33 gives notional 33 USDT and initial margin 1.65 USDT. Price loss to the stop is 0.165 plus fees of 0.0329175, giving 0.1979175 USDT. Net target profit is 0.3957855 USDT. A change in fees or prices requires recalculation.
Actual stop execution may differ from the modelled price. Record actual commission and results after trading, not the calculator’s estimate.
''')

section(MANUAL, 'Защита счетов и актуальность сигналов', 'Account protection and signal validity', '''
## Дневные лимиты
Откройте «Обзор → Защита счетов». Выберите ручной счет либо валюту Binance USD-M и настройте абсолютный дневной предел убытка. Защита выключена по умолчанию: включите ее явно. Проверьте комиссии, резерв проскальзывания и часовой пояс торгового дня.
Учитывается чистый реализованный результат дня; у Binance включаются комиссия и funding, но не переводы и не нереализованный P&L. Если хотя бы один включенный счет нарушил лимит или необходимые данные устарели, новые входные оповещения приостанавливаются для всех наблюдаемых карточек. Запись архива продолжается.
Достигнутый дневной лимит фиксируется до следующего торгового дня и сохраняется после перезапуска. Простое повышение лимита не снимает сработавший дневной запрет. Отключение защиты является явным обходом контроля. Это ограничение оповещений TraderApp, а не запрет ордеров в Binance.
## Риск открытых позиций
Панель использует доступные данные позиций и защитных ордеров. Подтвержденная защита требует соответствия инструмента, направления, объема и типа стопа; частичное покрытие или отсутствие данных показываются как неизвестный риск, а не ноль. Записанный вручную стоп не считается проверенным брокерским ордером.
## Жизненный цикл сигнала
Сигнал может стать просроченным после трех свечей подтверждающего таймфрейма. Уход цены более чем на половину исходной дистанции риска отмечается как поздний вход. Пробой стопа, нарушение зоны или достижение цели меняют статус. Отметка «цель достигнута» описывает наблюдаемую цену, а не прибыль вашего счета.
## Сигнал и фактическая сделка
На вкладке сравнения выберите сигнал и реальные исполнения Binance USDT. Укажите относящиеся к полному циклу входы, выходы и funding. Объемы должны сходиться, направление hedge-позиции — совпадать, история — покрывать весь цикл. Дубликаты, развороты внутри неполного цикла и неподходящие валюты не принимаются как достоверная завершенная сделка.
Удаление связи не удаляет биржевые исполнения. Статистика стратегий разделена по счету, валюте, анализатору и таймфреймам. Малые выборки отмечаются отдельно; меньше 30 наблюдений недостаточно для уверенного вывода о стабильности.
''', '''
## Daily limits
Open Overview → Account protection. Select a manual account or Binance USD-M currency and set an absolute daily loss limit. Protection is off by default: enable it explicitly. Review fee settings, slippage reserve and trading-day timezone.
The monitor uses net realised daily results; Binance includes commission and funding, but excludes transfers and unrealised P&L. If any enabled account breaches its limit or required data is stale, new entry alerts pause across monitored cards. Archive recording continues.
A breached daily limit remains latched until the next trading day and survives restarting. Simply increasing the limit does not clear a triggered daily restriction. Disabling protection explicitly bypasses it. This controls TraderApp alerts, not order placement in Binance.
## Open position risk
The panel uses available positions and protective orders. Verified protection requires a matching instrument, side, coverage and stop type; partial coverage or missing data produces unknown risk rather than zero. A manually recorded stop is not a verified broker order.
## Signal lifecycle
A signal may expire after three confirmation-timeframe candles. Price moving more than half the initial risk distance is marked as a late entry. A stop breach, zone invalidation or target hit changes status. “Target reached” describes observed price, not profit in your account.
## Signal and actual trade
In the comparison tab, select a signal and actual Binance USDT fills. Select entries, exits and funding belonging to one complete cycle. Quantities must balance, hedge side must agree and history must cover the whole cycle. Duplicates, reversals inside an incomplete cycle and unsuitable currencies cannot be accepted as a reliable completed trade.
Removing an association does not delete exchange fills. Strategy statistics are separated by account, currency, analyser and timeframes. Small samples are labelled; fewer than 30 observations do not support a confident claim of stability.
''')

section(MANUAL, 'Планы стратегии и подготовка сделки', 'Plans strategies and trade preparation', '''
В «Планирование → Дневной план» выберите счет и дату. Запишите направление, уровни, разрешенные стратегии, максимальное число сделок, предел реализованного убытка, новости и заметки. Новости вводятся пользователем; наличие поля не означает автоматическую загрузку новостной ленты.
В стратегиях используйте шаблон или создайте копию с собственным чек-листом. Встроенные защищенные шаблоны и уже сохраненные снимки правил не следует путать с текущей редактируемой стратегией. Изменение стратегии не переписывает задним числом условия ранее подготовленной сделки.
Мастер подготовки сделки связывает счет, инструмент и стратегию. Последовательно выполните обязательные пункты, опишите setup, добавьте снимок графика, задайте вход, SL, TP, риск и параметры пересчета. Перед сохранением программа повторно проверяет ограничения и согласованность цен.
Исполнение импортируется отдельно. Для автоматического сопоставления плана со сделкой должны однозначно совпасть счет, символ, направление, временное окно и допустимое отклонение входа. Если кандидатов несколько или условия нарушены, ручной разбор предпочтительнее случайного связывания. Разбор после входа не следует выдавать за план, составленный до сделки.
Обучающие материалы и словарь помогают понять обозначения. Исторический тест анализатора использует заданные свечи и допущения исполнения. Его результат не заменяет проверку многошагового живого подтверждения, ликвидности и фактических расходов.
''', '''
In Planning → Daily plan, select an account and date. Record direction, levels, permitted strategies, maximum trade count, realised loss limit, news and notes. News is user-entered; the field does not imply an automatically loaded news feed.
In Strategies, use a template or create a copy with your own checklist. Protected built-in templates and saved rule snapshots are distinct from the current editable strategy. Editing a strategy does not retroactively rewrite the conditions of a prepared trade.
The trade preparation wizard links account, instrument and strategy. Complete required checks, describe the setup, attach a chart screenshot and set entry, SL, TP, risk and conversion parameters. Before saving, the application rechecks limits and price consistency.
Execution is imported separately. Automatic plan-to-trade matching requires an unambiguous account, symbol, side, time window and entry-price tolerance. Multiple candidates or failed conditions require review rather than arbitrary linking. A review written after entry should not be presented as a pre-trade plan.
Learning material and the glossary explain terminology. Historical analyser tests use selected candles and execution assumptions. Their results do not replace validation of live multi-stage confirmation, liquidity and actual trading costs.
''')

section(MANUAL, 'Обзор статистика журнал и календарь', 'Dashboard statistics journal and calendar', '''
## Обзор и статистика
Выберите период и счет. Карточки показывают ручные, проп и подключенные биржевые счета раздельно. Для Binance проверяйте, относятся ли цифры к Spot или USD-M, какой валюте и какому окну истории. Чистый P&L, оборот, комиссии, funding, баланс и equity описывают разные стороны счета.
Доля прибыльных и убыточных записей зависит от типа данных. Отдельная биржевая реализация может быть частью позиции; число прибыльных реализаций нельзя безоговорочно называть долей прибыльных полных сделок. Для полных циклов используйте проверенные связи сигналов с исполнениями.
График дневного результата использует записи выбранного периода. Нет данных, нулевая прибыль и неполная синхронизация — разные состояния. USD, USDT и другие валюты сохраняются отдельно.
## Архив сделок
Фильтруйте закрытые сделки по счету, инструменту, стратегии, сессии, результату, ошибке и дате. Просматривайте исходный план, снимки, дисциплину и заметки. Экспорт CSV относится к выбранной выборке; проверьте фильтры перед выгрузкой. Скрытие записи из архива сохраняет ее финансовое влияние на счет.
## Журнал
Создайте запись по дате, добавьте выводы, настроение, теги и снимки. Галерея использует реальные прикрепленные изображения. Для одной записи поддерживается до десяти изображений размером до 10 MiB каждое. Не прикрепляйте секретные API-данные.
## Календарь
Календарь показывает закрытые сделки по дате закрытия и записи событий. Неделя начинается с понедельника. Плавающая прибыль и переводы не превращаются в результат закрытого дня.
Экономические события можно импортировать из UTF-8 CSV размером до 1 MiB и до 1 000 строк с заголовком date,time,currency,impact,title. Проверьте предварительный просмотр, даты, время и дубликаты. Заметка календаря от ассистента — отдельная запись, а не проверенная экономическая новость.
''', '''
## Dashboard and statistics
Select an account and period. Cards keep manual, prop and connected exchange accounts separate. For Binance, check whether figures concern Spot or USD-M, which currency and which history window. Net P&L, turnover, commissions, funding, balance and equity describe different aspects of an account.
Winning and losing record percentages depend on the data type. An exchange realisation may be part of a position; profitable realisation count is not automatically a full-trade win rate. Use validated signal-to-execution associations for complete cycles.
Daily results use records in the selected period. No data, zero profit and incomplete synchronisation are different states. USD, USDT and other currencies remain separate.
## Trade archive
Filter closed trades by account, instrument, strategy, session, result, mistake and date. Review original plans, screenshots, discipline and notes. CSV export uses the selected records; check filters before exporting. Hiding an archive entry retains its financial effect on the account.
## Journal
Create a dated entry with conclusions, mood, tags and screenshots. The gallery uses actual attached images. One entry supports up to ten images of up to 10 MiB each. Do not attach secret API information.
## Calendar
The calendar displays closed trades by closing date and event records. Weeks start on Monday. Floating profit and transfers do not become closed-day results.
Economic events can be imported from a UTF-8 CSV of up to 1 MiB and 1,000 rows with the header date,time,currency,impact,title. Review the preview, dates, times and duplicates. An assistant calendar note is a separate record, not a verified economic news event.
''')

section(MANUAL, 'Ассистент локальный ИИ и голос', 'Assistant local AI and voice', '''
## Бесплатный локальный режим
Для локальных ответов используется Ollama, для распознавания речи — локальный Whisper, для озвучивания — доступные системные голоса. Облачный ключ ИИ не требуется. Модели необходимо сначала скачать; потребуются интернет, место на диске и достаточные ресурсы компьютера. Это не отменяет тарифы отдельных источников рыночных данных.
1. Установите Ollama для Windows и поддерживаемый 64-разрядный Python с launcher для локального голосового компонента.
2. В настройках ассистента откройте подготовку бесплатного локального режима. Выполните проверку компонентов и загрузку выбранных моделей.
3. Выберите доступную локальную модель Ollama, например установленную qwen3:4b. Сервер ожидается на localhost:11434.
4. Для речи выберите local и модель Whisper base либо small. Small требует больше ресурсов.
5. Включите локальный режим, отправьте короткий текст и проверьте ответ. Затем переходите к микрофону.
## Имя внешность и голос
Задайте собственное имя ассистента. Доступны торговые варианты внешности, включая terminal, bull, bear, quant, gold и bitcoin. Можно переместить персонажа, выбрать системный голос, скорость, высоту, громкость и автоматическое озвучивание. Распознавание казахской речи и наличие казахского голоса Windows — разные возможности.
## Микрофон
Разрешите микрофон в самом приложении и в настройках конфиденциальности Windows для настольных приложений. Выберите рабочий вход, проверьте уровень, нажмите кнопку речи и завершите запись. Просмотрите распознанный текст перед отправкой. Для распознавания доступны auto, kk, ru и en; качество зависит от шума, произношения и модели.
Для обращения по имени включите соответствующее прослушивание и назовите заданное имя. Оно работает, пока приложение и сеанс прослушивания активны, приостанавливается во время ответа и завершается по тайм-ауту или ошибке. Локальная обработка идет фрагментами, поэтому это не гарантированное мгновенное распознавание без задержки.
## Действия ассистента
Можно попросить открыть раздел, подготовить дневной план или заметку календаря. Перед записью действия нужно проверить и подтвердить. Укажите год и точную дату для «18 ноября», счет для плана и ограничения в числах. Доступные действия ограничены реализацией: ассистент не управляет произвольными программами и не торгует.
Ответ строится на доступном контексте приложения. Запрос «какие новости сегодня» не запускает самостоятельный сбор всех текущих новостей. Неполный ответ или неподходящий формат действия не должен сохраняться как выполненная команда.
Облачный провайдер выбирается отдельно и требует собственного ключа и условий оплаты. Перед его использованием учитывайте передачу запроса и предоставленного контекста внешнему сервису.
''', '''
## Free local mode
Local answers use Ollama, speech recognition uses local Whisper and speech output uses available system voices. No cloud AI key is required. Models must first be downloaded, requiring internet access, disk space and adequate computer resources. This does not remove charges or limits imposed by market-data providers.
1. Install Ollama for Windows and a supported 64-bit Python with launcher for local voice components.
2. In assistant settings, open the free local setup. Check prerequisites and download selected models.
3. Select an available local Ollama model, such as an installed qwen3:4b. The server is expected at localhost:11434.
4. For speech, choose local and Whisper base or small. Small requires more resources.
5. Enable local mode, send a short text and verify the response before testing the microphone.
## Name appearance and voice
Set your own assistant name. Trading-oriented skins include terminal, bull, bear, quant, gold and bitcoin. Move the companion and select a system voice, speed, pitch, volume and automatic speech. Recognising Kazakh speech and having a Kazakh Windows voice are separate capabilities.
## Microphone
Allow microphone access in the application and Windows desktop-app privacy settings. Select a working input, check its level, start speech and finish recording. Review the transcript before sending. Recognition supports auto, kk, ru and en; quality depends on noise, pronunciation and model.
Enable name listening to address the assistant by its configured name. It works while the application and listening session remain active, pauses during answers and ends on timeout or error. Local audio is processed in chunks, so instant zero-delay recognition is not guaranteed.
## Assistant actions
Ask it to open a section, prepare a daily plan or create a calendar note. Review and confirm before records are written. Specify a year and exact date for “18 November”, an account for a plan and numerical limits. Actions are limited to implemented capabilities: the assistant does not control arbitrary programs or trade.
Responses use available application context. Asking for today’s news does not independently fetch all current news. An incomplete response or malformed action must not be saved as a completed command.
A cloud provider is selected separately and requires its own key and billing terms. Consider that requests and supplied context are transmitted to that external service.
''')

section(MANUAL, 'Типичные ошибки и восстановление работы', 'Common errors and recovery', '''
| Сообщение или симптом | Что проверить |
| Authentication failed или Binance -2015 | Правильность HMAC key и secret, публичный IP, доступ к нужному рынку, состояние счета. Исправьте подключение и повторите тест |
| Disconnected без нового снимка | Последнюю успешную синхронизацию и подробную ошибку. Не считайте прежний баланс актуальным |
| Ключ имеет лишние разрешения | Создайте ключ для чтения. Не добавляйте торговые права для обхода проверки |
| Источник ограничил частоту запросов | Подождите автоматическую паузу. Не нажимайте обновление многократно |
| Дневной лимит Twelve Data исчерпан | Дождитесь сброса квоты или измените тариф у провайдера; сократите число наблюдаемых потоков |
| Нет сигнала 3/3 | Свежесть свечей, сессии, выбранную модель и все этапы подтверждения; отсутствие сигнала не обязательно ошибка |
| Сигнал есть в архиве но нет звука | Новизну события, настройки громкости, защиту счетов, системные уведомления и работу приложения |
| Канал Telegram не найден | Точное @имя или отрицательный ID, правильный бот, членство и права публикации |
| Микрофон не записывает | Разрешения приложения и Windows, выбранный вход, уровень звука и установку голосовой модели |
| Ollama недоступен | Работу сервера localhost:11434 и наличие выбранной локальной модели |
| Ответ ассистента неполный | Упростите запрос, проверьте модель и повторите; не считайте действие выполненным |
| Вместо TraderApp открывается Electron | Запускайте установленный ярлык TraderApp, а не electron.exe. Удалите старое закрепление и закрепите правильное окно |
| Баланс и P&L не совпадают | Разницу между пополнениями, переводами, открытым результатом, комиссиями, funding и периодом истории |
При обращении за помощью укажите версию приложения, раздел, последовательность действий, точный текст ошибки, время и часовой пояс. Перед отправкой снимка скройте ключи, токены, секреты и личные данные. Успешный тест доступа не подтверждает наличие полной истории за произвольный период.
''', '''
| Message or symptom | What to check |
| Authentication failed or Binance -2015 | HMAC key and secret, public IP, selected market access and account state. Correct the connection and test again |
| Disconnected with no new snapshot | Last successful sync and detailed error. Do not treat the previous balance as current |
| Excessive key permissions | Create a read-only key. Do not add trading rights to bypass validation |
| Provider rate limit | Allow the automatic pause to finish. Avoid repeated refresh clicks |
| Twelve Data daily quota exhausted | Wait for reset or change the provider plan; reduce monitored streams |
| No 3/3 signal | Fresh candles, sessions, selected model and every confirmation stage; no signal is not necessarily a fault |
| Archived signal but no sound | Event novelty, volume settings, account protection, system notifications and whether the app is running |
| Telegram channel not found | Exact @name or negative ID, correct bot, membership and posting rights |
| Microphone records nothing | Application and Windows permissions, input device, sound level and voice model installation |
| Ollama unavailable | Server at localhost:11434 and the selected local model |
| Incomplete assistant answer | Simplify the request, check the model and retry; do not assume the action succeeded |
| Electron opens instead of TraderApp | Launch the installed TraderApp shortcut, not electron.exe. Unpin the old shortcut and pin the correct window |
| Balance differs from P&L | Deposits, transfers, open P&L, commissions, funding and history-period differences |
When requesting help, provide the version, section, steps, exact error, time and timezone. Hide keys, tokens, secrets and personal details in screenshots. A successful access test does not confirm complete history for an arbitrary period.
''')

section(MANUAL, 'Резервное копирование и ежедневная работа', 'Backup and daily operation', '''
## Резервная копия
1. Завершите TraderApp через меню значка в области уведомлений.
2. Откройте %APPDATA%\\TraderApp в Проводнике. Установленная, тестовая и разработческая версии могут использовать разные каталоги.
3. Скопируйте весь каталог в защищенное место, включая traderapp.sqlite, оставшиеся WAL/SHM-файлы, изображения, вложения и настройки. Не копируйте только базу работающего приложения.
4. Подпишите копию датой и версией. Защитите ее как личные финансовые данные.
5. Для восстановления полностью завершите совместимую версию, сохраните текущую папку отдельно и восстановите копию целиком. После запуска проверьте счета, сделки и вложения.
Секреты шифруются средствами Windows и могут не расшифроваться под другим пользователем или на другом компьютере. В таком случае заново подключите сервисы. Одного CSV экспорта недостаточно для полного восстановления настроек, снимков и связей.
## Перед торговой сессией
- Проверьте выбранный счет, валюту, дату, часовой пояс и состояние источников.
- Обновите биржевой снимок, убедитесь в полноте нужной истории и проверьте открытые позиции.
- Запишите дневной план и лимит; включите необходимые защитные проверки.
- Подтвердите актуальность сигнала, цены и спецификацию инструмента, затем рассчитайте объем.
## После торговой сессии
- Синхронизируйте или внесите фактические закрытия, комиссии и funding.
- Проверьте связь сигнала со сделкой и различия между планом и исполнением.
- Запишите ошибки и выводы в журнал, просмотрите статистику отдельно по счетам.
- Выполните резервное копирование перед обновлением или переносом программы.
''', '''
## Backup
1. Quit TraderApp from its notification-area menu.
2. Open %APPDATA%\\TraderApp in File Explorer. Installed, test and development versions may use different folders.
3. Copy the entire folder to a protected location, including traderapp.sqlite, remaining WAL/SHM files, images, attachments and preferences. Do not copy only the database while the application is running.
4. Label the backup with date and version. Protect it as personal financial data.
5. To restore, fully quit a compatible version, preserve the current folder separately and restore the whole backup. Check accounts, trades and attachments after launch.
Secrets are encrypted using Windows facilities and may not decrypt under another user or on another computer. Reconnect services if necessary. CSV export alone cannot fully restore settings, screenshots and associations.
## Before a trading session
- Check the selected account, currency, date, timezone and source health.
- Refresh the exchange snapshot, verify required history coverage and review open positions.
- Record the daily plan and limits; enable the required protection checks.
- Confirm signal validity, prices and instrument specifications, then calculate quantity.
## After a trading session
- Synchronise or record actual closes, commissions and funding.
- Review signal-to-trade associations and differences between plan and execution.
- Record mistakes and conclusions in the journal; review each account separately.
- Back up before updating or moving the application.
''')

section(MANUAL, 'Термины и справочные материалы', 'Terms and reference material', '''
| Термин | Значение |
| TP и SL | Цель фиксации прибыли и защитный стоп |
| RR и BE | Отношение потенциальной прибыли к риску и безубыточность |
| P&L и DD | Прибыль или убыток и просадка |
| Equity и balance | Стоимость с учетом открытого результата и баланс по правилам источника |
| Funding | Периодический платеж между сторонами бессрочного фьючерса; может быть расходом или доходом |
| HTF и LTF | Старший и младший таймфреймы |
| HH HL LH LL | Повышающиеся максимумы и минимумы; понижающиеся максимумы и минимумы |
| BSL SSL EQH EQL | Ликвидность над максимумами или под минимумами; равные максимумы или минимумы |
| PDH PDL EQ OTE | Максимум и минимум прошлого дня; равновесие диапазона; область оптимального входа по модели |
| ATR и EMA | Средний истинный диапазон и экспоненциальная скользящая средняя |
| NFP CPI FOMC PCE GDP PMI | Названия экономических публикаций и индикаторов; наличие термина не означает загрузку свежего значения |
Точная логика распознавания относится к конкретной версии алгоритма. Словарь не обещает автоматическое использование каждого термина как отдельного фильтра сигнала.
Официальные справочники для настройки сервисов, проверенные 24 октября 2026 года:
- Binance API Management: https://www.binance.com/en-AE/support/faq/detail/360002502072
- Telegram BotFather: https://core.telegram.org/bots/features
- Telegram Bot API: https://core.telegram.org/bots/api
- Twelve Data credits: https://support.twelvedata.com/en/articles/5615854-credits
- Ollama Windows: https://docs.ollama.com/windows
- MetaTrader 5 authorization: https://www.metatrader5.com/en/terminal/help/startworking/authorization
Названия кнопок внешних сервисов и тарифы могут изменяться. Для устройства TraderApp, формул и границ реализации используйте отдельный отчет версии 0.6.22.
''', '''
| Term | Meaning |
| TP and SL | Take-profit target and protective stop |
| RR and BE | Reward-to-risk ratio and break-even |
| P&L and DD | Profit or loss and drawdown |
| Equity and balance | Value including open results and balance under the source’s accounting rules |
| Funding | Periodic payment between perpetual futures participants; it can be a cost or income |
| HTF and LTF | Higher and lower timeframes |
| HH HL LH LL | Higher highs and lows; lower highs and lows |
| BSL SSL EQH EQL | Liquidity above highs or below lows; equal highs or lows |
| PDH PDL EQ OTE | Previous day high and low; range equilibrium; model-defined optimal entry area |
| ATR and EMA | Average true range and exponential moving average |
| NFP CPI FOMC PCE GDP PMI | Economic release and indicator names; having a term does not imply live values are fetched |
Exact recognition rules belong to a particular algorithm version. The glossary does not promise automatic use of every term as a separate signal filter.
Official service references checked on 24 October 2026:
- Binance API Management: https://www.binance.com/en-AE/support/faq/detail/360002502072
- Telegram BotFather: https://core.telegram.org/bots/features
- Telegram Bot API: https://core.telegram.org/bots/api
- Twelve Data credits: https://support.twelvedata.com/en/articles/5615854-credits
- Ollama Windows: https://docs.ollama.com/windows
- MetaTrader 5 authorization: https://www.metatrader5.com/en/terminal/help/startworking/authorization
External service labels and plans can change. See the separate 0.6.22 report for TraderApp architecture, formulas and implementation boundaries.
''')

# TraderApp 2.0.0

Windows-қа арналған трейдер журналы: MetaTrader 5 графигі, қадамдап анализ жасау, сауда жоспары, журнал және Claude көмекшісі бір терезеде. Программа мәміле ашпайды және сату-сатып алу кеңесін бермейді.

**Автор:** Қалдарбек Берік Мұратұлы / Kaldarbek Berik Muratuly

[**Жүктеу: TraderApp-2.0.0-x64-Setup.exe**](https://github.com/berikkqw/TraderApp/releases/latest)

![MT5 графигі мен бес қадамдық анализ](docs/images/chart-guide.png)

*Суреттегі бағалар үлгі үшін алынған.*

## Не істей алады

- **График.** MT5 терминалындағы шамдар, M1–D1, бірнеше қойынды, тренд сызығы, деңгей, аймақ, Фибоначчи, лонг/шорт және басқа сызу құралдары.
- **Анализ панелі.** Бес қадам: тренд, деңгейлер, болжам, кіру-стоп-мақсат, жоспар. Пайда/тәуекел мен лот өзі есептеледі.
- **Бағалар тізімі.** Таңдаған құралдардың MT5-тегі бағасы мен күндік өзгерісі.
- **Claude.** Сұраққа жазып жауап береді, күндік брифинг жасайды, графикті өзің үйреткен стратегиямен ғана талдайды. Микрофонмен айтуға да болады, сөзді компьютердің өзі таниды.
- **Жаңалықтар.** Investing.com экономикалық күнтізбесі мен нарық тақырыптары.
- **Жоспар мен журнал.** Күн жоспары, стратегия карточкалары, мәміле журналы, архив, қателер тізімі.
- **Лот калькуляторы** және MT5 шоттарын тек оқу режимінде көру.
- Қазақ, орыс, ағылшын тілдері; күндізгі және түнгі көрініс.

## Орнату

1. [Releases](https://github.com/berikkqw/TraderApp/releases/latest) бетінен `TraderApp-2.0.0-x64-Setup.exe` файлын жүктеп, іске қос.
2. Программа әр компьютерге жеке лицензия сұрайды. Экрандағы құрылғы кодын авторға жібер, келген `.traderlicense` файлын таңда. Толығы: [LICENSING.md](docs/LICENSING.md).
3. График пен шоттар үшін ашық MetaTrader 5, 64 биттік Python және `MetaTrader5` пакеті керек: `pip install -r electron/mt5-bridge/requirements.txt`.
4. Claude үшін компьютерде Claude Code орнатылып, өз аккаунтыңмен кірілген болуы керек.

Орнатушыға Microsoft сертификатымен қол қойылмаған, сондықтан Windows ескерту көрсетуі мүмкін. Толық нұсқаулық: [INSTALLATION.md](INSTALLATION.md).

## Кратко по-русски

Журнал трейдера для Windows: график из MetaTrader 5 с инструментами рисования, пошаговый анализ (тренд, уровни, сценарий, вход со стопом и целью, план), новости, план дня, журнал сделок, калькулятор лота и помощник Claude. Программа не открывает сделки и не даёт торговых советов. Установщик лежит в [Releases](https://github.com/berikkqw/TraderApp/releases/latest). Для запуска нужна лицензия на компьютер: пришлите автору код устройства с экрана.

## In English

A trading journal for Windows: MetaTrader 5 charts with drawing tools, a five-step analysis guide, news, day plans, a trade journal, a lot calculator and a Claude assistant. It places no orders and gives no trading advice. The installer is in [Releases](https://github.com/berikkqw/TraderApp/releases/latest). Each computer needs a licence: send the author the device code shown on screen.

## Әзірлеу

Node.js 22.16 немесе одан жаңа нұсқа керек.

```powershell
npm ci
npm run dev
npm test
npm run build
```

| Папка | Ішінде |
|---|---|
| `src/` | интерфейс (React) |
| `electron/` | негізгі процесс, дерекқор, MT5 және Claude байланысы |
| `shared/` | ортақ типтер |
| `scripts/` | тексеру және жинау скрипттері |
| `docs/` | құжаттар |

## Деректер

Барлық дерек компьютердің өзінде, `%APPDATA%\TraderApp` папкасында сақталады. Claude-қа сұрақ қойғанда сұрақ пен оған қажет деректер Anthropic-ке жіберіледі. Жаңартпас бұрын программаны толық жауып, осы папканы көшіріп қой.

## Құқықтар

© Kaldarbek Berik Muratuly. Барлық құқықтар қорғалған. Бөгде компоненттер: [THIRD_PARTY_NOTICES.txt](THIRD_PARTY_NOTICES.txt).

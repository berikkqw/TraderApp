# TraderApp iPhone қосымшасы

Автор: Қалдарбек Берік Мұратұлы. Дайындалған күні: 2026-11-23.

## Қазіргі нәтиже

TraderApp үшін Capacitor 8.6.2 негізіндегі iOS Xcode жобасы дайындалды.
Қосымша интерфейсі құрылғыға бірге орнатылады; қашықтағы сайтты ашатын `server.url` қолданылмайды.
Bundle ID: `kz.berik.traderapp`. Нұсқа: 0.3.0, build 1. iOS 15 және жоғары.

- Нарық: BTC, ETH, SOL, XRP үшін ашық Binance USD-M бағалары; интернет және Binance қолжетімділігі қажет.
- Риск: кіру, SL, TP, депозит, комиссия, сырғу бойынша жергілікті есептеу.
- Журнал: осы қосымшаның құрылғыдағы сақтау орнында сақталатын жоспарлар.
- Экспорт: iOS Share Sheet арқылы JSON файлын Files-қа сақтау немесе пайдаланушы таңдаған жерге бөлісу.
- Көшіру: iOS Clipboard арқылы баға мен көлемді көшіру.
- Сигналдар және бот: авторизациясы бар native сервер қосылмағандықтан бұғатталған.

Бұл толық desktop функциялары бар дайын App Store релизі емес. Windows шоттары, Telegram,
жеке Binance балансы және фондық бот бұл iOS жинағына әлі қосылмаған.
Қазіргі жеке Sites сессиясын iOS ішіне көшіруге немесе API кілттерін жинаққа салуға болмайды.
Бұрынғы серверде Binance HTTP 403 берген; бұл интеграцияны бөлек шешу қажет.

## Windows-та жаңарту

Жоба түбірінде:
```powershell
npm run sync:ios
```
Бұл интерфейсті жинап, Xcode жобасына көшіреді. Windows-та iOS компиляторы жоқ,
сондықтан осы команда iPhone-ға орнатылатын IPA жасамайды.

## Бұлттағы Mac-та тексеру

Дайын `TraderApp-iOS-0.3.0-Source.zip` архивін Mac-қа көшіріп, ашыңыз.
Архивте iOS жобасы, жиналған интерфейс және тек Capacitor-ға қажетті шағын package.json бар;
Electron мен Windows дерекқоры қажет емес. Node.js 22+ және Xcode 26+ орнатылған болсын.

```bash
cd TraderApp-iOS-0.3.0
npm ci --ignore-scripts
bash scripts/ios-simulator-build.sh
open ios/App/App.xcodeproj
```

Xcode-та App схемасын және iPhone симуляторын таңдаңыз, Run басыңыз.
Калькуляторды, журналды, қайта ашқаннан кейін сақталуын, көшіруді және Share Sheet-ті тексеріңіз.
Windows-та жасалған веб-тест native плагиндердің iPhone-да жұмысын толық растамайды.

## TestFlight арқылы iPhone-ға орнату

1. Apple Developer мүшелігі бар өз Apple аккаунтыңызбен Xcode-қа кіріңіз. Құпиясөзді чатқа жібермеңіз.
2. App → Signing & Capabilities ішінде өз Team таңдаңыз, Automatically manage signing қосыңыз.
3. Bundle ID өз аккаунтыңызда бос болмаса, Xcode-та және capacitor.config.json ішінде бірдей жаңа ID қойыңыз, қайта sync орындаңыз.
4. App Store Connect-те сол Bundle ID-мен TraderApp қолданбасын жасаңыз.
5. Xcode-та нақты құрылғыға арналған Generic iOS Device таңдаңыз; Product → Archive орындаңыз.
6. Organizer → Distribute App → App Store Connect арқылы тексеріп жүктеңіз.
7. TestFlight-та өңдеу аяқталғаннан кейін тестер қосыңыз. Сыртқы тестерге Apple тексеруі қажет болуы мүмкін.
8. iPhone-ға TestFlight орнатып, шақыру арқылы TraderApp-ты орнатыңыз.

Әр жаңа жүктеуде build нөмірін арттырыңыз. Apple сертификаттары, provisioning profile және
App Store Connect рұқсаты бұл архивте жоқ. Қолтаңбалау, Mac-та компиляция және нақты iPhone тесті әлі орындалмады.

## Деректер және жариялау алдында

Журнал Windows/PWA журналынан бөлек. Қосымшаны өшіру жергілікті журналды жоя алады:
алдымен экспорт жасаңыз. Биржалық ордерлер жіберілмейді.
Privacy manifest экспортқа қолданылатын файл уақыты API себебін көрсетеді.
App Store privacy жауаптарын, Binance-ке желілік сұрауларды, лицензиялар мен экспортқа
қатысты сұрақтарды релиз алдындағы нақты функцияларға сәйкес автор тексеруі тиіс.

## Ресми нұсқаулықтар

- https://capacitorjs.com/docs/ios
- https://capacitorjs.com/docs/getting-started/environment-setup
- https://developer.apple.com/testflight/

## Тексеру мәртебесі

Windows-та TypeScript және iOS веб-жинағы тексеріледі, Capacitor sync орындалады.
Mac/Xcode компиляциясының, code signing және нақты iPhone құрылғысының нәтижесін
осы жерге тек орындалғаннан кейін қосыңыз.

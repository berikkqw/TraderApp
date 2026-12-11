# TraderApp лицензиясы және қорғауы

Автор: Қалдарбек Берік Мұратұлы / Калдарбек Берик Муратулы / Kaldarbek Berik Muratuly.
Нұсқа: 0.6.26. Бұл құжат техникалық белсендіру жүйесін сипаттайды.

## Қалай жұмыс істейді

Таратылатын Windows қосымшасы іске қосылғанда лицензияны негізгі Electron процесінде тексереді. Жарамды лицензиясыз дерекқор мен сауда сервистері іске қосылмайды. Белсендіру терезесінде компьютер кодын көшіруге және `.traderlicense` файлын ашуға болады. Терезе қазақша, орысша және ағылшынша нұсқауды қатар көрсетеді.

Әр лицензия бір компьютердің Windows MachineGuid мәнінен алынған SHA-256 кодына байланған. Бастапқы MachineGuid лицензияға жазылмайды және серверге жіберілмейді. Windows қайта орнатылғанда немесе компьютер ауысқанда жаңа код және жаңа лицензия қажет болуы мүмкін. Компьютердің клоны бірдей MachineGuid сақтаса, оны бұл офлайн жүйе ажырата алмайды.

Лицензия Ed25519 жабық кілтімен қол қойылады. Қосымшада тек тексеретін ашық кілт бар. Лицензия файлы шифрланбаған, ішінде клиенттің сіз енгізген аты мен мерзімі бар; банктік/API құпиялары жоқ. Белсендірудің жергілікті күйі Windows safeStorage арқылы шифрланады. Қолдан жасалған, басқа компьютерге арналған, мерзімі өткен және пішімі бұзылған лицензия қабылданбайды.

Жұмыс кезінде лицензия әр IPC сұрауында және әр минутта тексеріледі. Мерзімі өткенде жаңа әрекеттер бұғатталады; қосымша бір минут ішінде қайта іске қосылып, белсендіру терезесіне өтеді. Telegram сигналдарын жіберу де лицензия күйімен тексеріледі. Мәмілелер, фотолар және шоттар жойылмайды.

Бұл нұсқа офлайн: төлем қабылдау, айлық автоматты жазылым және қашықтан лицензияны қайтарып алу сервері жоқ. Мерзімді лицензияны автор жаңадан шығарады. Компьютер сағатын бес минуттан көп кері қою анықталса, уақытты түзету қажет. Жергілікті күйді толық қалпына келтіру немесе өшіру арқылы сағат тексеруін айналып өтуге болады; сенімді уақыт пен қашықтан қайтарып алу үшін сервер қажет.

## Авторға арналған құрал

Жоба ішінде бір рет жасалған ашық кілт: `build-resources/license-public.pem`.
Жабық кілт: `license-owner/issuer.dpapi`. Ол Windows DPAPI CurrentUser арқылы шифрланған; оны сол Windows пайдаланушысы аша алады. Бұл буманы ешкімге жібермеңіз. Жинаққа тек ашық кілт көшіріледі. Git жабық кілт бумасын елемейді.

Алғаш рет жаңа жобаға кілт жасау командасы төмендегідей. Осы жұмыс кеңістігінде кілт жасалып қойған: оны ауыстырмаңыз, әйтпесе бұрынғы лицензиялар жұмыс істемейді.

```powershell
node scripts/license-owner.mjs init
```

Клиент компьютер кодын жібергеннен кейін, `DEVICE_CODE` орнына сол 64 таңбалық кодты жазыңыз. Файлдың баратын бумасы алдын ала болуы керек. Құрал бар файлдың үстіне жазбайды.

```powershell
node scripts/license-owner.mjs issue DEVICE_CODE "Client name" permanent license-owner/client.traderlicense
node scripts/license-owner.mjs issue DEVICE_CODE "Client name" 2027-01-01 license-owner/client-until-2027.traderlicense
```

`2027-01-01` — сол күннің **басындағы 00:00 UTC** мезетінде аяқталады. `permanent` — мерзімсіз. Клиентке тек жасалған `.traderlicense` файлын беріңіз. Ол іске қосқанда файлды таңдайды; кейін Баптаулар → Лицензия арқылы ауыстырады. Әр компьютерге жеке файл шығарыңыз.

Өз компьютеріңіз үшін `DEVICE_CODE` орнына `this-pc` қолдануға болады. Осы компьютерге автордың мерзімсіз файлы дайын: `license-owner/owner.traderlicense`. Ол қолданыстағы сауда профиліне автоматты енгізілген жоқ.

## Жабық кілттің резервтік көшірмесі

DPAPI файлының көшірмесі басқа Windows пайдаланушысына өздігінен ашылмайды. Компьютерді ауыстырудан немесе Windows орнатудан бұрын тасымалданатын, парольмен шифрланған резерв жасаңыз. Пароль кемінде 16 таңба болуы керек. Оны PowerShell тарихына ашық мәтінмен енгізбеңіз:

```powershell
$backupPassword = Read-Host 'Backup password' -MaskInput
$env:TRADERAPP_LICENSE_BACKUP_PASSWORD = $backupPassword
try {
  node scripts/license-owner.mjs export-backup license-owner/issuer-backup.private.pem
} finally {
  Remove-Item Env:TRADERAPP_LICENSE_BACKUP_PASSWORD
  $backupPassword = $null
}
```

Бұл команда PowerShell 7 үшін. Шифрланған резервті бөлек қауіпсіз тасымалдағышта, паролін одан бөлек сақтаңыз. Жабық кілт жоғалса, сол ашық кілтпен жаңа лицензия шығару мүмкін болмайды.

Қалпына келтіру: таза автор жұмыс кеңістігінде, `issuer.dpapi` және `license-public.pem` әлі болмаған кезде, сол парольді орта айнымалысына уақытша орнатып:

```powershell
node scripts/license-owner.mjs restore-backup X:/secure/issuer-backup.private.pem
```

Құрал бастапқы кілтті жаңа Windows пайдаланушысына қайта шифрлайды және дәл сол ашық кілтті қайтарады. Қалпына келтіргеннен кейін орта айнымалысын тазалаңыз. Резервті немесе паролін клиентке жібермеңіз.

## Жинақтау және қорғау

```powershell
npm run build
npm run package:dir
npm run test:packaged
npm run package:win
```

`package:dir` жергілікті тексеруге арналған жиналған буманы жасайды. `package:win` үшін Windows code-signing сертификаты талап етіледі; сертификат болмаса таратуға арналған қол қойылған Setup жасалмайды. Сертификат лицензияны белсендіру кілтінен бөлек. Қол қою тәртібі `INSTALLATION.md` ішінде.

Жинақтаушы ашық кілт барын және оның құрастырылған көшірмеге сәйкес екенін тексереді. Electron fuses: RunAsNode, NODE_OPTIONS және Node инспектор аргументтері өшірілген; тек app.asar жүктеледі және оның тұтастығы тексеріледі. Клиент нұсқасында DevTools өшірілген. Source map пен тесттер жинаққа кірмейді. Кілт шығарғыш scripts/ пен license-owner/ жинақ файлдарының рұқсат тізіміне кірмейді.

Тұтастық тексеруі кодты шифрламайды. Білікті шабуылшы қол қойылмаған орындаушы файлды өзгерте алады. Кодқа толық көшіруден қорғаныс берілмейді. Цифрлық қолтаңба өзгерісті анықтауға көмектеседі, ал Windows оны қолдануды жүйенің саясатына қарай шешеді. ASAR сыртындағы Python көпірлері мен native модульдер ASAR тексеруінің бөлігі емес.

`npm run dev` / `npm start` бастапқы кодпен жұмыс істеу үшін лицензиясыз әзірлеуші режимін қолданады. Клиентке бастапқы кодты, node_modules бумасын немесе жабық кілтті таратпаңыз. Таратылатын `.exe` ішінде профиль айнымалысы арқылы белсендіруді айналып өтетін режим жоқ.

Лицензия мерзімі өтіп деректер керек болса, қолданбаны жауып `%APPDATA%/TraderApp` бумасының толық резервін алыңыз. Базаны және тіркемелерді өшірмеңіз; жаңа жарамды лицензия енгізілгенде сол деректер ашылады.

## Русский

Лицензия привязана к одному компьютеру, подписана Ed25519 и проверяется в основном процессе. При запуске скопируйте код компьютера, получите у автора файл `.traderlicense` и откройте его в окне активации. Продление доступно в Настройки → Лицензия. `permanent` означает бессрочную лицензию; дата в команде выдачи — начало указанного дня по UTC. Данные счетов и сделок при истечении лицензии не удаляются.

Автор выдает лицензии отдельной командой `issue`, указанной выше. Закрытый ключ хранится в `license-owner/issuer.dpapi`, зашифрован для текущего пользователя Windows и не входит в Setup. Сначала создайте переносной зашифрованный резерв командой `export-backup`; пароль храните отдельно. Не заменяйте исходную пару ключей. Офлайн лицензии нельзя отозвать удаленно; автоматических платежей и сервера подписок нет. Для распространения подписанного Setup нужен отдельный сертификат подписи кода Windows. Техническая защита не означает регистрацию авторских прав и не обеспечивает абсолютную защиту от копирования.

## English

Licenses are bound to one computer, signed with Ed25519 and verified in the Electron main process. At startup, copy the device code, request a `.traderlicense` file from the author, and import it in the activation dialog. Renewals can be imported under Settings → License. `permanent` means perpetual; an expiry date in the issuer command means the start of that date in UTC. Account and trade data are preserved when a license expires.

The author issues licenses with the `issue` command above. The private key is in `license-owner/issuer.dpapi`, encrypted for the current Windows user and excluded from Setup. Create a portable encrypted backup with `export-backup` and keep its password separately. Do not replace the original issuer key pair. This offline implementation does not provide remote revocation, automatic payments or a subscription server. A separate Windows code-signing certificate is required for a signed distribution installer. Technical activation does not register copyright or guarantee protection against copying.

## Техникалық дереккөздер

- https://nodejs.org/api/crypto.html
- https://www.electronjs.org/docs/latest/api/safe-storage
- https://www.electronjs.org/docs/latest/tutorial/asar-integrity
- https://www.electron.build/v26/docs/tutorials/adding-electron-fuses/

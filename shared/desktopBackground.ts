export type DesktopEvent = 'open-analysis' | 'resume';
export interface BackgroundStatus {
  trayAvailable: boolean;
  notificationsEnabled: boolean;
  notificationsSupported: boolean;
  notificationFailed: boolean;
}
export const backgroundText = {
  ru: {
    open: 'Открыть TraderApp', analysis: 'Сигналы', quit: 'Выйти полностью',
    notifications: 'Уведомления Windows', test: 'Проверить уведомление',
    running: 'TraderApp работает в фоне', hidden: 'Окно скрыто. Сигналы продолжают отслеживаться. Нажмите значок рядом с часами, чтобы вернуться.',
    help: '× скрывает окно в значок рядом с часами. «Выйти полностью» в меню значка завершает работу. Нужны интернет и включённый компьютер; во сне сигналы не отслеживаются. Звук регулируется отдельно выше.',
    delivery: 'Если тест не появился, проверьте уведомления TraderApp и режим «Не беспокоить» в Windows.',
    unavailable: 'Значок в системном трее недоступен. Закрытие окна завершит приложение.',
    failed: 'Windows не удалось показать уведомление. Проверьте настройки уведомлений.',
    testBody: 'Тест уведомлений. Это не торговый сигнал. Нажмите, чтобы открыть анализ.',
    testSent: 'Запрос отправлен в Windows. Проверьте баннер или центр уведомлений.',
    zone: 'Цена вошла в зону', sweep: 'Снятие ликвидности', entry: 'Подтверждение структуры',
    paused: 'Мониторинг прерван. Откройте TraderApp для восстановления.',
  },
  kk: {
    open: 'TraderApp ашу', analysis: 'Сигналдар', quit: 'Толық шығу',
    notifications: 'Windows хабарламалары', test: 'Хабарламаны тексеру',
    running: 'TraderApp фонда жұмыс істейді', hidden: 'Терезе жасырылды. Сигналдар бақыланып жатыр. Қайту үшін сағат жанындағы белгішені басыңыз.',
    help: '× терезені сағат жанындағы белгішеге жасырады. Белгіше мәзіріндегі «Толық шығу» жұмысты тоқтатады. Интернет пен қосулы компьютер қажет; ұйқы режимінде сигналдар бақыланбайды. Дыбыс жоғарыда бөлек реттеледі.',
    delivery: 'Тест көрінбесе, Windows ішіндегі TraderApp хабарламаларын және «Мазаламау» режимін тексеріңіз.',
    unavailable: 'Жүйелік науа белгішесі қолжетімсіз. Терезені жапқанда қолданба тоқтайды.',
    failed: 'Windows хабарламаны көрсете алмады. Хабарлама баптауларын тексеріңіз.',
    testBody: 'Хабарламаларды тексеру. Бұл сауда сигналы емес. Талдауды ашу үшін басыңыз.',
    testSent: 'Сұрау Windows жүйесіне жіберілді. Баннерді немесе хабарлама орталығын тексеріңіз.',
    zone: 'Баға зонаға кірді', sweep: 'Өтімділік алынды', entry: 'Құрылым расталды',
    paused: 'Бақылау үзілді. Қалпына келтіру үшін TraderApp ашыңыз.',
  },
  en: {
    open: 'Open TraderApp', analysis: 'Signals', quit: 'Quit completely',
    notifications: 'Windows notifications', test: 'Test notification',
    running: 'TraderApp is running in the background', hidden: 'Window hidden. Signal monitoring continues. Click the icon beside the clock to return.',
    help: '× hides the window to the tray beside the clock. “Quit completely” in the tray menu stops the app. An awake computer and internet are required; monitoring stops during sleep. Sound is controlled separately above.',
    delivery: 'If the test does not appear, check Windows notification permissions for TraderApp and Do Not Disturb.',
    unavailable: 'The system tray is unavailable. Closing the window will exit the app.',
    failed: 'Windows could not display the notification. Check notification settings.',
    testBody: 'Notification test, not a trading signal. Click to open analysis.',
    testSent: 'Request sent to Windows. Check the banner or notification center.',
    zone: 'Price entered zone', sweep: 'Liquidity swept', entry: 'Structure confirmed',
    paused: 'Monitoring interrupted. Open TraderApp to recover.',
  },
} as const;

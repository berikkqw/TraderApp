import { AppUpdates } from './app-updates.js';
import { MobileBridge } from './mobile-bridge.js';
let mobileBridge:MobileBridge|undefined;
import { RiskDesk } from './risk-desk.js';
import { PaperBot } from './paper-bot.js';
let paperBot: PaperBot | undefined;
import { registerRiskDeskIpc } from './ipc/risk-desk.js';
import { app, BrowserWindow, clipboard, dialog, globalShortcut, nativeImage, nativeTheme, net, Notification, powerMonitor, protocol, safeStorage, shell, type IpcMainInvokeEvent } from 'electron';
import { windowsIdentity } from './windows-identity.js';
import { DesktopBackground } from './desktop-background.js';
import { handleIpc, setLicenseGuard } from './ipc/handle.js';
import { LicenseRuntime } from './license-runtime.js';
import type Database from 'better-sqlite3';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openDatabase } from './db.js';
import { registerSettingsIpc } from './ipc/settings.js';
import { registerAccountsIpc } from './ipc/accounts.js';
import { registerBrokerIpc } from './ipc/broker.js';
import { registerExchangesIpc } from './ipc/exchanges.js';
import { ExchangeService } from './exchange-service.js';
import { registerInstrumentsIpc } from './ipc/instruments.js';
import { registerStrategiesIpc } from './ipc/strategies.js';
import { BrokerService } from './broker-service.js';
import { createMt5Client } from './mt5-client.js';
import { setAccountIdentityDecoder } from './accounts.js';
import { readStatementFile } from './statement-file.js';
import { registerPlanningIpc } from './ipc/planning.js';
import { ScreenshotStore } from './screenshots.js';
import { registerArchiveIpc } from './ipc/archive.js';
import { registerJournalCalendarIpc } from './ipc/journal-calendar.js';
import { readNewsCsvFile } from './news-file.js';
import { registerChartsIpc } from './ipc/charts.js';
import { registerAnalysisIpc } from './ipc/analysis.js';
import { registerDashboardIpc } from './ipc/dashboard.js';
import { MarketOverview } from './market-overview.js';
import { AssistantService } from './assistant.js';
import { allowAssistantMicrophone } from './assistant-audio.js';
import { microphoneText } from '../shared/microphone.js';
import { registerAssistantIpc } from './ipc/assistant.js';
import { registerMarketsIpc } from './ipc/markets.js';
import { getSettings } from './settings.js';
import { TelegramService } from './telegram.js';
import { registerTelegramIpc } from './ipc/telegram.js';
import type { ThemePreference } from '../shared/settings.js';
import { MEDIA_SCHEME } from '../shared/workspace.js';
import { registerWorkspaceIpc, VideoStore } from './ipc/workspace.js';
import { registerAiIpc } from './ipc/ai.js';
import { AiAgent } from './ai-agent.js';
import { VoiceService } from './voice.js';
import { SkillLearner, SkillStore } from './skills.js';
import { registerSkillsIpc } from './ipc/skills.js';
import { ChartFeed, type FeedTimeframe } from './chart-feed.js';
import { DrawingFiles } from './drawing-files.js';
import { CloudVoice } from './cloud-voice.js';
import { VideoWatcher } from './video-watch.js';
import { registerVoiceIpc } from './ipc/voice.js';
import { MarketNews } from './market-news.js';
import { CALENDAR_PARTITION, isInvestingHost, isWidgetUrl } from '../shared/marketNews.js';

// Strategy videos stream from userData through a read-only, privileged scheme.
protocol.registerSchemesAsPrivileged([{ scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true } }]);

const themeBackgrounds = { night: '#08090B', day: '#F7F7F5' };
function resolvedTheme(preference: ThemePreference): 'night' | 'day' {
  return preference === 'system' ? (nativeTheme.shouldUseDarkColors ? 'night' : 'day') : preference;
}

const dirname = path.dirname(fileURLToPath(import.meta.url));
const appIconPath = app.isPackaged
  ? path.join(process.resourcesPath, 'icon.ico')
  : path.join(dirname, 'assets/icon.ico');
const rendererFile = path.join(dirname, '../../dist/index.html');
const devUrl = !app.isPackaged ? process.env.VITE_DEV_SERVER_URL : undefined;
const rendererUrl = devUrl ?? pathToFileURL(rendererFile).href;
let window: BrowserWindow | null = null;
let db: Database.Database | undefined;
let broker: BrokerService | undefined;
let exchanges: ExchangeService | undefined;
let assistant: AssistantService | undefined;
let riskDesk:RiskDesk|null=null;
let telegram: TelegramService | undefined;
let charts: ReturnType<typeof registerChartsIpc> | undefined;
let background: DesktopBackground | undefined;
let licensing: LicenseRuntime | undefined;
let updates: AppUpdates | undefined;
let microphoneConsent: string | null = null;
let microphonePrompt: Promise<boolean> | null = null;
let voice: VoiceService | undefined;
let chartFeed: ChartFeed | undefined;
let voiceMicrophone = false;
const voiceConsentFile = () => path.join(app.getPath('userData'), 'voice-microphone.json');
function microphoneAllowed(): boolean {
  if (voiceMicrophone) return true;
  const preferences = assistant?.personalization();
  return !!preferences?.microphoneEnabled && microphoneConsent === preferences.speechProvider;
}

const shellIdentity = windowsIdentity(app.isPackaged, Boolean(process.env.TRADERAPP_USER_DATA));
app.setName(shellIdentity.name);
app.setAppUserModelId(shellIdentity.id);
if (process.platform === 'win32') app.setToastActivatorCLSID(shellIdentity.clsid);
const userDataPath = process.env.TRADERAPP_USER_DATA ?? path.join(app.getPath('appData'), 'TraderApp');
mkdirSync(userDataPath, { recursive: true });
app.setPath('userData', userDataPath);
const primaryInstance = app.requestSingleInstanceLock();
if (!primaryInstance) app.quit();
app.on('second-instance', () => background?.show());

async function createWindow(): Promise<void> {
  const theme = db ? getSettings(db).theme : 'night';
  window = new BrowserWindow({
    title: 'TraderApp',
    icon: appIconPath,
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: themeBackgrounds[resolvedTheme(theme)],
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      backgroundThrottling: false,
      preload: path.join(dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
      devTools: !app.isPackaged,
      additionalArguments: [`--traderapp-theme=${theme}`, `--traderapp-resolved-theme=${resolvedTheme(theme)}`],
    },
  });
  if (process.platform === 'win32' && app.isPackaged) {
    window.setAppDetails({
      appId: shellIdentity.id,
      appIconPath,
      appIconIndex: 0,
      relaunchDisplayName: 'TraderApp',
      relaunchCommand: `"${process.execPath}"`,
    });
  }
  background?.attach(window);
  window.once('ready-to-show', () => { window?.show(); });
  window.on('closed', () => { charts?.clearSubscriptions(); window = null; });
  window.webContents.on('did-start-navigation', (_event, _url, _inPlace, isMainFrame) => {
    if (isMainFrame) charts?.clearSubscriptions();
  });
  window.webContents.on('render-process-gone', () => { charts?.clearSubscriptions(); background?.interrupted(); });
  window.webContents.setWindowOpenHandler(({ url }) => {
    // Only library attribution and the course's two educational references.
    try {
      const target = new URL(url);
      const attribution = target.hostname === 'www.tradingview.com' && ['/', '/lightweight-charts/'].includes(target.pathname);
      const education = target.hostname === 'www.cmegroup.com' && [
        '/education/courses/technical-analysis/support-and-resistance',
        '/education/courses/trade-and-risk-management/proper-position-size',
      ].includes(target.pathname) && !target.search && !target.hash;
      if (target.protocol === 'https:' && !target.port && !target.username && !target.password && (attribution || education || isInvestingHost(target.hostname) || target.hostname === 'www.fxstreet.com' || (target.hostname === 'github.com' && target.pathname === '/berikkqw' && !target.search && !target.hash) || (target.hostname === 'aistudio.google.com' && target.pathname === '/apikey' && !target.search && !target.hash) || (target.hostname === 'claude.ai' && target.pathname === '/' && !target.search && !target.hash))) {
        void shell.openExternal(target.href).catch(() => { /* Opening a browser must not interrupt the chart. */ });
      }
    } catch { /* Reject malformed URLs. */ }
    return { action: 'deny' };
  });
  window.webContents.on('will-navigate', event => { event.preventDefault(); });
  // The only embedded page is the Investing.com calendar. It runs in its own sandbox with no access to the app.
  window.webContents.on('will-attach-webview', (event, preferences, params) => {
    delete preferences.preload; Object.assign(preferences, { nodeIntegration: false, nodeIntegrationInSubFrames: false, contextIsolation: true, sandbox: true, webSecurity: true });
    if (params.partition !== CALENDAR_PARTITION || !isWidgetUrl(params.src ?? '')) event.preventDefault();
  });
  window.webContents.on('did-attach-webview', (_event, guest) => {
    guest.session.setPermissionCheckHandler(() => false);
    guest.session.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    guest.on('will-navigate', (event, url) => { if (!isWidgetUrl(url)) event.preventDefault(); });
    guest.setWindowOpenHandler(({ url }) => {
      try { const target = new URL(url); if (target.protocol === 'https:' && isInvestingHost(target.hostname)) void shell.openExternal(target.href).catch(() => {}); } catch { /* Reject malformed URLs. */ }
      return { action: 'deny' };
    });
  });
  window.webContents.session.setPermissionCheckHandler((contents, permission, _origin, details) => permission === 'media'
    && allowAssistantMicrophone(microphoneAllowed(), contents === window?.webContents, rendererUrl, details));
  window.webContents.session.setPermissionRequestHandler((contents, permission, callback, details) => callback(permission === 'media'
    && allowAssistantMicrophone(microphoneAllowed(), contents === window?.webContents, rendererUrl, details)));
  await window.loadURL(rendererUrl);
}

function failStartup(error: unknown): void {
  console.error('TraderApp startup failed:', error);
  db?.close();
  dialog.showErrorBox('TraderApp', 'Не удалось запустить приложение. Проверьте доступ к папке данных.\nҚолданбаны іске қосу мүмкін болмады. Деректер қалтасына қолжетімділікті тексеріңіз.');
  app.exit(1);
}

if (primaryInstance) void app.whenReady().then(async () => {
  licensing = new LicenseRuntime(app.isPackaged, path.join(dirname, 'assets'), app.getPath('userData'));
  if (!await licensing.activate()) { app.quit(); return; }
  setLicenseGuard(() => licensing?.status().state === 'active');
  // Electron adopts the CLSID from an existing shortcut when the first toast is
  // created. Repair that shortcut BEFORE any notification APIs initialize.
  if (process.platform === 'win32') {
    const programs = path.join(app.getPath('appData'), 'Microsoft/Windows/Start Menu/Programs');
    mkdirSync(programs, { recursive: true });
    const registered = shell.writeShortcutLink(path.join(programs, `${shellIdentity.name}.lnk`), 'create', {
      target: process.execPath,
      args: app.isPackaged ? '' : `"${app.getAppPath()}"`,
      cwd: path.dirname(process.execPath),
      description: shellIdentity.name,
      icon: appIconPath, iconIndex: 0,
      appUserModelId: shellIdentity.id,
      toastActivatorClsid: shellIdentity.clsid,
    });
    if (!registered) console.warn('TraderApp notification shortcut registration failed');
    // Electron 44 opens these keys but does not create missing custom CLSIDs.
    // Scope registration to our identity; never reuse Electron's default CLSID.
    const activatorKey = `HKCU\\Software\\Classes\\CLSID\\{${shellIdentity.clsid}}`;
    try {
      const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/reg.exe');
      execFileSync(reg, ['add', activatorKey, '/ve', '/t', 'REG_SZ', '/d', `${shellIdentity.name} Notification Activator`, '/f'], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
      execFileSync(reg, ['add', `${activatorKey}\\LocalServer32`, '/ve', '/t', 'REG_SZ', '/d', `"${process.execPath}"`, '/f'], { windowsHide: true, stdio: 'ignore', timeout: 10000 });
    } catch { console.warn('TraderApp notification activation registration failed'); }
  }
  db = openDatabase(path.join(app.getPath('userData'), 'traderapp.sqlite'));
  background = new DesktopBackground(db, appIconPath, () => window, () => app.quit(), Date.now,
    !process.env.TRADERAPP_USER_DATA || process.env.TRADERAPP_NATIVE_NOTIFICATION_TEST === '1');
  background.start();
  broker = new BrokerService(db, {
    createClient: createMt5Client,
    cipher: {
      available: () => process.platform === 'win32' && safeStorage.isEncryptionAvailable(),
      encrypt: value => safeStorage.encryptString(value),
      decrypt: value => safeStorage.decryptString(value),
    },
    pickStatement: async () => {
      if (!window) return null;
      const selection = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'MetaTrader statement', extensions: ['html','htm','csv'] }] });
      if (selection.canceled || !selection.filePaths[0]) return null;
      return readStatementFile(selection.filePaths[0]);
    },
  });
  setAccountIdentityDecoder(broker.decodeIdentity);
  exchanges = new ExchangeService(db, {
    available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    encrypt: value => safeStorage.encryptString(value),
    decrypt: value => safeStorage.decryptString(value),
  });
  const isTrustedSender = (event: IpcMainInvokeEvent): boolean => {
    if (!window || event.sender !== window.webContents || event.senderFrame !== window.webContents.mainFrame) return false;
    const senderUrl = new URL(event.senderFrame.url);
    const expectedUrl = new URL(rendererUrl);
    const trustedPath = senderUrl.pathname === expectedUrl.pathname || (Boolean(devUrl) && senderUrl.pathname === '/design');
    return senderUrl.origin === expectedUrl.origin && trustedPath;
  };
  updates = new AppUpdates({current:app.getVersion(),packaged:app.isPackaged,publicKey:readFileSync(path.join(dirname,'assets/license-public.pem'),'utf8'),userData:app.getPath('userData'),exe:process.execPath,helper:path.join(dirname,'assets/update-helper.ps1'),backup:destination=>db!.backup(destination),quit:()=>app.quit()});
  handleIpc('update:status',isTrustedSender,()=>updates!.snapshot());
  handleIpc('update:check',isTrustedSender,()=>updates!.check());
  handleIpc('update:download',isTrustedSender,()=>updates!.download());
  handleIpc('update:install',isTrustedSender,()=>updates!.install());
  handleIpc('license:status', isTrustedSender, () => licensing!.status());
  handleIpc('license:import', isTrustedSender, () => licensing!.importFile());
  handleIpc('license:copy-device', isTrustedSender, () => {
    const code = licensing!.status().device;
    if (!code) return false;
    clipboard.writeText(code); return true;
  });
  handleIpc('assistant:microphone', isTrustedSender, async () => {
    if (!window || !assistant || !db) return false;
    if (microphoneAllowed()) return true;
    if (microphonePrompt) return microphonePrompt;
    const preferences = assistant.personalization();
    const text = microphoneText[getSettings(db).language];
    const target = window;
    microphonePrompt = (async () => {
      const choice = await dialog.showMessageBox(target, { type: 'question', title: text.title,
        message: text.message, detail: preferences.speechProvider === 'local' ? text.local : text.cloud,
        buttons: [text.cancel, text.allow], defaultId: 0, cancelId: 0, noLink: true });
      if (choice.response !== 1 || !assistant || target.isDestroyed()) return false;
      const current = assistant.personalization();
      if (current.speechProvider !== preferences.speechProvider) return false;
      if (!current.microphoneEnabled) assistant.personalize({ ...current, microphoneEnabled: true });
      microphoneConsent = current.speechProvider;
      return true;
    })();
    try { return await microphonePrompt; } finally { microphonePrompt = null; }
  });
  handleIpc('assistant:microphone-settings', isTrustedSender, async () => {
    if (process.platform !== 'win32') return false;
    try { await shell.openExternal('ms-settings:privacy-microphone'); return true; } catch { return false; }
  });
  registerSettingsIpc(db, isTrustedSender, settings => {
    window?.setBackgroundColor(themeBackgrounds[resolvedTheme(settings.theme)]);
    background?.refresh();
  });
  handleIpc('desktop:status', isTrustedSender, () => background!.status());
  handleIpc('desktop:notifications', isTrustedSender, enabled => background!.configure(enabled));
  handleIpc('desktop:test-notification', isTrustedSender, () => background!.test());
  nativeTheme.on('updated', () => {
    if (window && db?.open) window.setBackgroundColor(themeBackgrounds[resolvedTheme(getSettings(db).theme)]);
  });
  registerAccountsIpc(db, isTrustedSender);
  registerBrokerIpc(broker, isTrustedSender);
  registerExchangesIpc(exchanges, isTrustedSender);
  registerInstrumentsIpc(db, isTrustedSender);
  registerStrategiesIpc(db, isTrustedSender);
  registerAnalysisIpc(db, isTrustedSender);
  // TraderApp 2.0: the demo bot and the Android phone bridge were removed.
  registerDashboardIpc(db, isTrustedSender);
  const markets = new MarketOverview(db);
  registerMarketsIpc(markets, isTrustedSender);
  assistant = new AssistantService(db, {
    available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    encrypt: value => safeStorage.encryptString(value),
    decrypt: value => safeStorage.decryptString(value),
  }, markets, globalThis.fetch, Date.now);
  riskDesk = new RiskDesk(db, exchanges!);
  registerRiskDeskIpc(riskDesk,isTrustedSender);
  telegram = new TelegramService(db, {
    available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    encrypt: value => safeStorage.encryptString(value), decrypt: value => safeStorage.decryptString(value),
  });
  telegram.setProtection(()=>licensing?.status().state === 'active' && !riskDesk!.gate().blocked);
  registerTelegramIpc(telegram, isTrustedSender);
  registerAssistantIpc(assistant, isTrustedSender, input => { if(licensing?.status().state !== 'active')return; riskDesk?.recorded(input); if(riskDesk?.gate().blocked)return; try { background?.signals(input); } finally { telegram?.signals(input); } });
  registerArchiveIpc(db, isTrustedSender, async (csv, count) => {
    if (!window) return { cancelled: true, filePath: null, exported: 0 };
    const selected = await dialog.showSaveDialog(window, {
      defaultPath: `TraderApp-trades-${new Date().toISOString().slice(0,10)}.csv`,
      filters: [{ name: 'CSV', extensions: ['csv'] }], properties: ['showOverwriteConfirmation'],
    });
    if (selected.canceled || !selected.filePath) return { cancelled: true, filePath: null, exported: 0 };
    try { await writeFile(selected.filePath, csv, 'utf8'); }
    catch { throw new Error('EXPORT_FAILED'); }
    return { cancelled: false, filePath: selected.filePath, exported: count };
  });
  const screenshots = new ScreenshotStore(app.getPath('userData'));
  const pickImage = async (store: ScreenshotStore) => {
    if (!window) return null;
    const selected = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'Screenshot', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    const file = selected.filePaths[0];
    if (selected.canceled || !file) return null;
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > 10 * 1024 * 1024) throw new Error('SCREENSHOT_INVALID');
    const picture = nativeImage.createFromBuffer(readFileSync(file));
    const size = picture.getSize();
    if (picture.isEmpty() || size.width * size.height > 40_000_000) throw new Error('SCREENSHOT_INVALID');
    return store.save(picture.toPNG());
  };
  registerPlanningIpc(db, isTrustedSender, screenshots, () => pickImage(screenshots));
  const journalImages = new ScreenshotStore(app.getPath('userData'), 'journal-attachments');
  registerJournalCalendarIpc(db, isTrustedSender, journalImages, () => pickImage(journalImages), async () => {
    if (!window) return null;
    const selected = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'News CSV (UTF-8)', extensions: ['csv'] }] });
    if (selected.canceled || !selected.filePaths[0]) return null;
    return readNewsCsvFile(selected.filePaths[0]);
  });
  const videos = new VideoStore(app.getPath('userData'));
  protocol.handle(MEDIA_SCHEME, request => {
    try {
      const url = new URL(request.url);
      if (url.hostname !== 'video') throw new Error('VIDEO_INVALID');
      const file = videos.file(decodeURIComponent(url.pathname.slice(1)));
      return net.fetch(pathToFileURL(file).toString(), { headers: request.headers });
    } catch { return new Response('Not found', { status: 404 }); }
  });
  registerWorkspaceIpc(db, isTrustedSender, { videos, imageValid: journalImages.valid, pickVideo: async () => {
    if (!window) return null;
    const selected = await dialog.showOpenDialog(window, { properties: ['openFile'], filters: [{ name: 'Video', extensions: ['mp4', 'webm', 'm4v', 'mov'] }] });
    return selected.canceled || !selected.filePaths[0] ? null : selected.filePaths[0];
  } });
  const cloudVoice = new CloudVoice(path.join(app.getPath('userData'), 'cloud-voice.bin'), {
    available: () => safeStorage.isEncryptionAvailable(), encrypt: text => safeStorage.encryptString(text), decrypt: data => safeStorage.decryptString(data),
  });
  voice = new VoiceService(path.join(app.getPath('userData'), 'local-ai'), undefined, cloudVoice);
  registerVoiceIpc(isTrustedSender, voice);
  const marketNews = new MarketNews((url, init) => net.fetch(url, init));
  handleIpc('market-news:list', isTrustedSender, request => marketNews.list(request));
  // Skills learned from the user's videos are also mirrored to ~/.claude/skills for Claude Code.
  const skillStore = new SkillStore(app.getPath('userData'), path.join(app.getPath('home'), '.claude', 'skills'));
  const learner = new SkillLearner(app.getPath('userData'), voice.local, skillStore, undefined, undefined, new VideoWatcher(() => cloudVoice.apiKey()));
  chartFeed = new ChartFeed();
  const feed = chartFeed;
  handleIpc('mt5:candles', isTrustedSender, async request => {
    const v = request as { symbol?: unknown; timeframe?: unknown; bars?: unknown; before?: unknown } | null;
    try {
      if (!v || typeof v.symbol !== 'string' || typeof v.timeframe !== 'string') throw new Error('VALIDATION_ERROR');
      if (v.before !== undefined) return { ok: true as const, value: await feed.older(v.symbol, v.timeframe as FeedTimeframe, v.before as number) };
      return { ok: true as const, value: await feed.rows(v.symbol, v.timeframe as FeedTimeframe, typeof v.bars === 'number' ? v.bars : 600) };
    } catch (error) {
      const code = error instanceof Error ? error.message : '';
      return { ok: false as const, error: (code.startsWith('MT5_') || code === 'VALIDATION_ERROR' ? code : 'MT5_BRIDGE_ERROR') as string };
    }
  });
  const drawingFiles = new DrawingFiles(app.getPath('userData'));
  handleIpc('mt5:drawings-load', isTrustedSender, async request => { try { return { ok: true as const, value: await drawingFiles.load(request?.symbol) }; } catch { return { ok: false as const }; } });
  handleIpc('mt5:drawings-save', isTrustedSender, async request => { try { await drawingFiles.save(request?.symbol, request?.drawings); return { ok: true }; } catch { return { ok: false }; } });
  registerAiIpc(isTrustedSender, new AiAgent(path.join(app.getPath('userData'), 'ai-work'), undefined, undefined,
    { skills: () => skillStore.promptText(), candles: target => feed.candles(target), strategy: id => skillStore.strategyText(id) }));
  registerSkillsIpc(isTrustedSender, skillStore, learner, () => window ?? null,
    () => (db ? getSettings(db).language : 'ru'), () => app.getPath('documents'));
  try { voiceMicrophone = JSON.parse(readFileSync(voiceConsentFile(), 'utf8')) === true; } catch { voiceMicrophone = false; }
  handleIpc('voice:microphone', isTrustedSender, async () => {
    if (voiceMicrophone) return true;
    if (!window || !db) return false;
    const text = microphoneText[getSettings(db).language];
    const choice = await dialog.showMessageBox(window, { type: 'question', title: text.title, message: text.message, detail: text.local,
      buttons: [text.cancel, text.allow], defaultId: 0, cancelId: 0, noLink: true });
    if (choice.response !== 1) return false;
    voiceMicrophone = true;
    await writeFile(voiceConsentFile(), 'true').catch(() => {});
    return true;
  });
  charts = registerChartsIpc(db, isTrustedSender, {
    available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    encrypt: value => safeStorage.encryptString(value),
    decrypt: value => safeStorage.decryptString(value),
  }, message => {
    if (window && !window.isDestroyed() && !window.webContents.isDestroyed()) window.webContents.send('chart:event', message);
  });
  broker.start();
  await createWindow();
  // Talk to Claude from any window: Ctrl+Shift+Space starts listening, the second press sends.
  try { globalShortcut.register('CommandOrControl+Shift+Space', () => { if (window && !window.isDestroyed()) window.webContents.send('voice:hotkey'); }); } catch { /* Another app may own the shortcut. */ }
  if (process.platform === 'win32') {
    // Also handle Action Center notifications whose original JS object is gone,
    // including activation queued while the app was starting.
    Notification.handleActivation(() => background?.show('open-analysis'));
  }
  powerMonitor.on('resume', () => background?.resume());
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) void createWindow().catch(failStartup);
    else background?.show();
  });
}).catch(failStartup);
app.on('before-quit', () => { globalShortcut.unregisterAll(); mobileBridge?.stop(); updates?.dispose(); paperBot?.dispose(); licensing?.dispose(); riskDesk?.dispose(); telegram?.dispose(); background?.dispose(); assistant?.dispose(); voice?.dispose(); chartFeed?.close(); charts?.dispose(); broker?.stop(); exchanges?.stop(); if (db?.open) db.close(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });


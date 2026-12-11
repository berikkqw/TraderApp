import { signalModelLabel } from '../shared/strategyPresets.js';
import { isConfirmedEntry } from '../src/domain/confirmedEntry.js';
import { Menu, Notification, Tray, type BrowserWindow } from 'electron';
import type Database from 'better-sqlite3';
import type { BackgroundStatus, DesktopEvent } from '../shared/desktopBackground.js';
import { backgroundText } from '../shared/desktopBackground.js';
import type { SignalArchiveInput } from '../shared/signalArchive.js';
import { timeframeSeconds } from '../shared/charts.js';
import { getSettings } from './settings.js';

/** The hidden window retains its market subscriptions and analysis worker. */
export class DesktopBackground {
  private tray: Tray | null = null;
  private quitting = false;
  private hideHintShown = false;
  private failed = false;
  private notifications = new Set<Notification>();
  private lastTest = -Infinity;
  constructor(private db: Database.Database, private icon: string,
    private getWindow: () => BrowserWindow | null, private quit: () => void,
    private now = Date.now, private nativeNotifications = true) {}

  private text() { return backgroundText[getSettings(this.db).language]; }
  status(): BackgroundStatus {
    const row = this.db.prepare("SELECT value FROM settings WHERE key='desktop.notifications'").get() as {value:string} | undefined;
    return {trayAvailable:!!this.tray && !this.tray.isDestroyed(), notificationsEnabled:row?.value !== 'false',
      notificationsSupported:this.nativeNotifications && Notification.isSupported(), notificationFailed:this.failed};
  }
  start() {
    try {
      this.tray = new Tray(this.icon);
      this.tray.on('click', () => this.show());
      this.tray.on('double-click', () => this.show());
      this.refresh();
    } catch { this.tray?.destroy(); this.tray = null; }
  }
  refresh() {
    if (!this.tray || this.tray.isDestroyed()) return;
    const t = this.text();
    this.tray.setToolTip('TraderApp');
    this.tray.setContextMenu(Menu.buildFromTemplate([
      {label:t.open, click:() => this.show()},
      {label:t.analysis, click:() => this.show('open-analysis')},
      {type:'separator'},
      {label:t.notifications, type:'checkbox', checked:this.status().notificationsEnabled,
        click:item => { this.configure(item.checked); }},
      {label:t.test, click:() => { this.test(); }},
      {type:'separator'},
      {label:t.quit, click:() => { this.beginQuit(); this.quit(); }},
    ]));
  }
  attach(window: BrowserWindow) {
    window.on('close', event => {
      if (this.quitting || !this.tray || this.tray.isDestroyed()) return;
      event.preventDefault();
      window.hide();
      if (!this.hideHintShown) {
        this.hideHintShown = true;
        this.notify(this.text().running, this.text().hidden);
      }
    });
  }
  show(event?: DesktopEvent) {
    const window = this.getWindow();
    if (!window || window.isDestroyed()) return;
    if (window.isMinimized()) window.restore();
    window.show(); window.focus();
    if (window.webContents.isCrashed()) { window.webContents.reload(); return; }
    if (event) window.webContents.send('desktop:event', event);
  }
  resume() {
    const window = this.getWindow();
    if (!window || window.isDestroyed() || window.webContents.isDestroyed()) return;
    window.webContents.send('desktop:event', 'resume' satisfies DesktopEvent);
  }
  interrupted() {
    this.tray?.setToolTip(this.text().paused);
    this.notify('TraderApp', this.text().paused);
  }
  configure(raw: unknown) {
    if (typeof raw !== 'boolean') throw new Error('INVALID_REQUEST');
    this.db.prepare("INSERT INTO settings(key,value) VALUES('desktop.notifications',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(String(raw));
    this.refresh();
    return this.status();
  }
  test() {
    if (this.now() - this.lastTest >= 3000) {
      this.lastTest = this.now();
      this.notify('TraderApp', this.text().testBody, 'open-analysis');
    }
    return this.status();
  }
  /** Called only after the archive committed newly inserted, validated events. */
  signals(input: SignalArchiveInput) {
    const step = timeframeSeconds[input.confirmation];
    const fresh = input.events.filter(e => {
      // EntryEvent.time is the candle CLOSE time, not the candle open.
      const age = this.now() / 1000 - e.time;
      return age >= 0 && age <= Math.max(120, Math.min(step, 300));
    });
    for (const stage of ['entry'] as const) {
      const events = fresh.filter(isConfirmedEntry);
      if (!events.length) continue;
      const models = [...new Set(events.map(e => `${signalModelLabel(e.strategyId,e.analyzerId)} ${e.zone!.direction.toUpperCase()}`))].join(', ');
      const e = events[0];
      const levels = `Entry ${e.entry} · SL ${e.stopLoss} · TP ${e.takeProfit}`;
      this.notify(`${input.symbol} · ${input.timeframe} → ${input.confirmation}`,
        `${this.text()[stage]} · ${models}\n${levels}`, 'open-analysis');
    }
  }
  private notify(title: string, body: string, event?: DesktopEvent) {
    if (!this.nativeNotifications || this.quitting || !this.status().notificationsEnabled) return;
    if (!Notification.isSupported()) { this.failed = true; return; }
    try {
      // Stage sounds come from SignalAudio; native toasts must not double them.
      const notification = new Notification({title, body, icon:this.icon, silent:true});
      this.notifications.add(notification);
      const release = () => this.notifications.delete(notification);
      notification.once('click', () => { this.show(event); release(); });
      notification.once('close', release);
      notification.once('failed', () => { this.failed = true; release(); });
      notification.once('show', () => { this.failed = false; });
      notification.show();
      while (this.notifications.size > 24) {
        const oldest = this.notifications.values().next().value!;
        oldest.close(); this.notifications.delete(oldest);
      }
    } catch { this.failed = true; }
  }
  beginQuit() { this.quitting = true; }
  dispose() {
    this.beginQuit();
    for (const notification of this.notifications) notification.close();
    this.notifications.clear();
    this.tray?.destroy(); this.tray = null;
  }
}

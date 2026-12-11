import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserWindow } from 'electron';
import type Database from 'better-sqlite3';
import { DesktopBackground } from './desktop-background.js';
import { openDatabase } from './db.js';
import { saveSignalEvents } from './signal-archive.js';
import type { SignalArchiveInput } from '../shared/signalArchive.js';

const fake = vi.hoisted(() => ({ supported:true, trayFails:false, notices:[] as unknown[], tray:null as unknown, menu:[] as {label?:string;click?: (item:{checked:boolean}) => void}[] }));
vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  return {
    Menu:{buildFromTemplate:(items:typeof fake.menu) => { fake.menu = items; return items; }},
    Tray:class extends EventEmitter {
      destroyed = false;
      constructor() { super(); if (fake.trayFails) throw new Error('No tray'); fake.tray = this; }
      setToolTip() {} setContextMenu() {} isDestroyed() { return this.destroyed; } destroy() { this.destroyed = true; }
    },
    Notification:class extends EventEmitter {
      static isSupported() { return fake.supported; }
      constructor(public options:Record<string, unknown>) { super(); fake.notices.push(this); }
      show() { this.emit('show'); } close() { this.emit('close'); }
    },
  };
});
let db: Database.Database, background: DesktopBackground, clock: number;
let window: EventEmitter & { hide:ReturnType<typeof vi.fn>; show:ReturnType<typeof vi.fn>; focus:ReturnType<typeof vi.fn>;
  restore:ReturnType<typeof vi.fn>; isMinimized:() => boolean; isDestroyed:() => boolean;
  webContents:{ send:ReturnType<typeof vi.fn>; reload:ReturnType<typeof vi.fn>; isCrashed:() => boolean; isDestroyed:() => boolean } };
const quit = vi.fn();
function batch(): SignalArchiveInput {
  const time = clock / 1000;
  return {provider:'binance',symbol:'BTCUSDT',timeframe:'M15',confirmation:'M1',events:[{
    id:'event',time,strategyId:'s',analyzerId:'ict',stage:'entry',
    touchedAt:time-180,sweptAt:time-120,completedAt:time-60,liquidity:101,structure:109,
    zone:{id:'z',low:100,high:110,direction:'buy',knownAt:time-1000},entry:110,stopLoss:100,takeProfit:130,
  }]};
}
type Notice = EventEmitter & {options:{title:string;body:string;silent:boolean}};
beforeEach(() => {
  clock = Date.parse('2026-10-21T12:00:00Z'); fake.supported = true; fake.trayFails = false; fake.notices = []; fake.menu = []; quit.mockClear();
  db = openDatabase(':memory:');
  window = Object.assign(new EventEmitter(), {hide:vi.fn(),show:vi.fn(),focus:vi.fn(),restore:vi.fn(),isMinimized:() => true,isDestroyed:() => false,
    webContents:{send:vi.fn(),reload:vi.fn(),isCrashed:() => false,isDestroyed:() => false}});
  background = new DesktopBackground(db,'icon.ico',() => window as unknown as BrowserWindow,quit,() => clock);
  background.start(); background.attach(window as unknown as BrowserWindow);
});
afterEach(() => { background.dispose(); db.close(); });
describe('background window lifecycle', () => {
  it('does not create native notifications from an isolated smoke-test profile', () => {
    background.dispose();
    background = new DesktopBackground(db, 'icon.ico', () => window as unknown as BrowserWindow, quit, () => clock, false);
    background.start();
    expect(background.test().notificationsSupported).toBe(false);
    expect(fake.notices).toHaveLength(0);
  });
  it('hides instead of destroying on close, restores on tray click, exits only from Quit', () => {
    const preventDefault = vi.fn();
    window.emit('close', {preventDefault});
    expect(preventDefault).toHaveBeenCalledOnce(); expect(window.hide).toHaveBeenCalledOnce(); expect(quit).not.toHaveBeenCalled();
    (fake.tray as EventEmitter).emit('click');
    expect(window.restore).toHaveBeenCalledOnce(); expect(window.show).toHaveBeenCalledOnce(); expect(window.focus).toHaveBeenCalledOnce();
    fake.menu.find(item => item.label === 'Выйти полностью')!.click!({checked:false});
    expect(quit).toHaveBeenCalledOnce();
    preventDefault.mockClear(); window.emit('close',{preventDefault}); expect(preventDefault).not.toHaveBeenCalled();
  });
  it('never hides an inaccessible window when tray creation fails', () => {
    background.dispose(); fake.trayFails = true;
    const other = new DesktopBackground(db,'bad-icon',() => null,quit);
    other.start(); other.attach(window as unknown as BrowserWindow);
    const preventDefault = vi.fn(); window.emit('close',{preventDefault});
    expect(preventDefault).not.toHaveBeenCalled(); expect(other.status().trayAvailable).toBe(false); other.dispose();
  });
  it('refreshes feeds on resume without bringing the window to front', () => {
    background.resume(); expect(window.webContents.send).toHaveBeenCalledWith('desktop:event','resume'); expect(window.show).not.toHaveBeenCalled();
  });
  it('recovers a crashed renderer when reopened', () => {
    window.webContents.isCrashed = () => true;
    background.show(); expect(window.webContents.reload).toHaveBeenCalledOnce();
  });
});
describe('native signal notifications', () => {
  it('notifies newly committed events once, even when archive IPC retries', () => {
    const input = batch();
    saveSignalEvents(db,input,clock,batch => background.signals(batch));
    saveSignalEvents(db,input,clock,batch => background.signals(batch));
    expect(fake.notices).toHaveLength(1);
    const notification = fake.notices[0] as Notice;
    expect(notification.options).toMatchObject({title:'BTCUSDT · M15 → M1',silent:true});
    expect(notification.options.body).toContain('ICT BUY'); expect(notification.options.body).toContain('SL 100');
    notification.emit('click');
    expect(window.webContents.send).toHaveBeenCalledWith('desktop:event','open-analysis');
  });
  it('groups correlated strategy events per stage while retaining all archive rows', () => {
    const input = batch(), event = input.events[0];
    input.events.push({...event,id:'smc',strategyId:'smc',analyzerId:'smc'},{...event,id:'sweep',stage:'sweep'});
    expect(saveSignalEvents(db,input,clock,b => background.signals(b))).toBe(3);
    expect(fake.notices).toHaveLength(1);
    expect((fake.notices[0] as Notice).options.body).toContain('ICT BUY, SMC BUY');
  });
  it('does not notify historical or not-yet-closed candles', () => {
    const input = batch();
    input.events[0].time -= 600; background.signals(input);
    input.events[0].time = clock / 1000 + 60; background.signals(input);
    expect(fake.notices).toHaveLength(0);
  });
  it('persists notification opt-out, validates input, and retains signal history', () => {
    background.configure(false);
    expect(() => background.configure('true')).toThrow('INVALID_REQUEST');
    expect(saveSignalEvents(db,batch(),clock,b => background.signals(b))).toBe(1);
    expect(fake.notices).toHaveLength(0);
    const other = new DesktopBackground(db,'icon',() => null,quit); expect(other.status().notificationsEnabled).toBe(false); other.dispose();
  });
  it('reports native notification failure and never loses a saved event', () => {
    saveSignalEvents(db,batch(),clock,b => background.signals(b));
    (fake.notices[0] as Notice).emit('failed'); expect(background.status().notificationFailed).toBe(true);
    expect(saveSignalEvents(db,batch(),clock,b => background.signals(b))).toBe(0);
    expect(saveSignalEvents(db,{...batch(),symbol:'ETHUSDT'},clock,() => {throw new Error('OS failure');})).toBe(1);
    expect(db.prepare('SELECT count(*) AS n FROM signal_archive').get()).toEqual({n:2});
  });
  it('rejects an invalid batch before any native notification', () => {
    const input = batch(); input.events.push({...input.events[0],entry:NaN});
    expect(() => saveSignalEvents(db,input,clock,b => background.signals(b))).toThrow(); expect(fake.notices).toHaveLength(0);
  });
  it('handles unsupported platforms and rate limits test requests', () => {
    fake.supported = false; background.test(); expect(background.status().notificationFailed).toBe(true);
    fake.supported = true; clock += 3001; background.test(); background.test();
    expect(fake.notices).toHaveLength(1); expect(background.status().notificationFailed).toBe(false);
    expect((fake.notices[0] as Notice).options.body).toContain('Это не торговый сигнал');
  });
  it.each(['ru','kk','en'])('localizes tray and notifications in %s', language => {
    db.prepare("UPDATE settings SET value=? WHERE key='language'").run(language);
    background.refresh(); background.test();
    expect(fake.menu[0].label).toContain('TraderApp'); expect(fake.notices).toHaveLength(1);
  });
});

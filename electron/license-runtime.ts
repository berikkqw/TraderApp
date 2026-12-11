import { app, clipboard, dialog, safeStorage } from 'electron';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { deviceCode, verifyLicense } from './license.js';
import type { LicenseStatus } from '../shared/license.js';

// Only the public verification key is shipped. No environment flag can bypass
// activation in a packaged executable, including isolated-profile flags.
export class LicenseRuntime {
  private token = '';
  private lastSeen = 0;
  private damaged = false;
  private publicKey = '';
  private device = '';
  private timer?: ReturnType<typeof setInterval>;
  private readonly file: string;
  constructor(private readonly packaged: boolean, assets: string, userData: string) {
    this.file = path.join(userData, 'activation.bin');
    if (!packaged) return;
    try {
      this.publicKey = readFileSync(path.join(assets, 'license-public.pem'), 'utf8');
      const reg = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32/reg.exe');
      const machine = execFileSync(reg, ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'], { windowsHide: true, encoding: 'utf8', timeout: 5000 });
      const guid = /MachineGuid\s+REG_SZ\s+([a-f0-9-]{36})/i.exec(machine)?.[1];
      if (!guid || !safeStorage.isEncryptionAvailable()) throw new Error('DEVICE_UNAVAILABLE');
      this.device = deviceCode(guid);
      if (existsSync(this.file)) {
        if (statSync(this.file).size > 32768) throw new Error('INVALID_STATE');
        const state = JSON.parse(safeStorage.decryptString(readFileSync(this.file))) as { token: string; lastSeen: number };
        if (typeof state.token !== 'string' || !Number.isSafeInteger(state.lastSeen) || state.lastSeen < 0) throw new Error('INVALID_STATE');
        this.token = state.token; this.lastSeen = state.lastSeen;
      }
    } catch { this.damaged = true; }
  }
  status(): LicenseStatus {
    if (!this.packaged) return { mode: 'development', state: 'active', device: '' };
    if (!this.device || !this.publicKey) return { mode: 'licensed', state: 'configuration', device: this.device };
    if (this.damaged) return { mode: 'licensed', state: 'invalid', device: this.device };
    if (!this.token) return { mode: 'licensed', state: 'missing', device: this.device };
    return verifyLicense(this.token, this.publicKey, this.device, Date.now(), this.lastSeen);
  }
  private persist() {
    const temporary = `${this.file}.tmp`;
    writeFileSync(temporary, safeStorage.encryptString(JSON.stringify({ token: this.token, lastSeen: this.lastSeen })), { mode: 0o600 });
    renameSync(temporary, this.file);
  }
  async importFile(): Promise<LicenseStatus> {
    if (!this.packaged) return this.status();
    const result = await dialog.showOpenDialog({ title: 'TraderApp — лицензия / License', properties: ['openFile'], filters: [{ name: 'TraderApp license', extensions: ['traderlicense'] }] });
    if (result.canceled || !result.filePaths[0]) return this.status();
    try {
      const file = result.filePaths[0];
      if (!statSync(file).isFile() || statSync(file).size > 8192) throw new Error('INVALID_LICENSE');
      const token = readFileSync(file, 'utf8').trim();
      const status = verifyLicense(token, this.publicKey, this.device, Date.now(), this.lastSeen);
      if (status.state !== 'active') return status;
      // Do not replace an existing working license if validation or storage fails.
      const old = { token: this.token, lastSeen: this.lastSeen, damaged: this.damaged };
      this.token = token; this.lastSeen = Math.max(Date.now(), this.lastSeen); this.damaged = false;
      try { this.persist(); } catch { Object.assign(this, old); throw new Error('LICENSE_SAVE_FAILED'); }
      return this.status();
    } catch { return { mode: 'licensed', state: 'invalid', device: this.device }; }
  }
  async activate(): Promise<boolean> {
    let state = this.status();
    while (state.state !== 'active') {
      const choice = await dialog.showMessageBox({ type: 'info', title: 'TraderApp — лицензия / License',
        message: 'Белсендіру қажет · Требуется активация · Activation required',
        detail: `Күйі / Статус / Status: ${state.state}\n\nКомпьютер коды / Код компьютера / Device code:\n${state.device || 'Unavailable'}\n\nКодты авторға жіберіп, лицензия файлын алыңыз.\nОтправьте код автору и получите файл лицензии.\nSend this code to the author to obtain a license file.`,
        buttons: ['Лицензияны ашу / Открыть / Import', 'Кодты көшіру / Копировать / Copy code', 'Шығу / Выход / Quit'], defaultId: 0, cancelId: 2, noLink: true });
      if (choice.response === 2) return false;
      if (choice.response === 1) clipboard.writeText(state.device);
      else state = await this.importFile();
    }
    if (this.packaged) {
      this.lastSeen = Math.max(Date.now(), this.lastSeen);
      this.persist();
      this.timer = setInterval(() => {
        if (this.status().state !== 'active') { app.relaunch(); app.quit(); return; }
        this.lastSeen = Math.max(this.lastSeen, Date.now());
        try { this.persist(); } catch { this.damaged = true; app.relaunch(); app.quit(); }
      }, 60_000);
      this.timer.unref();
    }
    return true;
  }
  dispose() { if (this.timer) clearInterval(this.timer); }
}

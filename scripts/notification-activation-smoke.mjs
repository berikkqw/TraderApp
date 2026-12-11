import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { editWindowsResources } from 'app-builder-lib/out/util/resEdit.js';
import os from 'node:os';
import path from 'node:path';
import { _electron as electron } from 'playwright';

const exec = promisify(execFile);
const profile = await mkdtemp(path.join(os.tmpdir(), 'traderapp-toast-check-'));
const installedShortcut = path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/TraderApp.lnk');
const before = await readFile(installedShortcut).catch(() => null);
// Native Electron uses EXE ProductName (not app.setName) for its shortcut.
// Give the disposable test copy a distinct ProductName to protect installed links.
const testApp = path.join(profile, 'app');
await cp(path.resolve('release/win-unpacked'), testApp, { recursive: true });
const executablePath = path.join(testApp, 'TraderApp.exe');
await editWindowsResources({ file: executablePath, versionStrings: { ProductName: 'TraderApp Test', FileDescription: 'TraderApp Test' }, fileVersion: '0.6.6', productVersion: '0.6.6.0' });
const env = { ...process.env, TRADERAPP_USER_DATA: path.join(profile, 'data'), TRADERAPP_NATIVE_NOTIFICATION_TEST: '1' };
delete env.ELECTRON_RUN_AS_NODE; delete env.VITE_DEV_SERVER_URL;
let app;
try {
  app = await electron.launch({ executablePath, env, timeout: 30000 });
  const page = await app.firstWindow();
  await page.getByRole('heading', { level: 1 }).waitFor();
  const shortcut = await app.evaluate(({ app, shell }) => shell.readShortcutLink(
    process.getBuiltinModule('node:path').join(app.getPath('appData'), 'Microsoft/Windows/Start Menu/Programs/TraderApp Test.lnk')));
  assert.equal(path.resolve(shortcut.target).toLowerCase(), executablePath.toLowerCase());
  assert.equal(shortcut.appUserModelId, 'com.traderapp.desktop.test');
  assert.equal(shortcut.toastActivatorClsid.replace(/[{}]/g, '').toUpperCase(), '1ED303F4-67E3-4EBA-B5C3-C47E35113987');
  const status = await page.evaluate(() => window.desktop.invoke('desktop:test-notification', undefined));
  console.log('Notification status:', JSON.stringify(status));
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
  const probe = path.join(profile, 'activate.ps1');
  await writeFile(probe, `$ErrorActionPreference='Stop'
$key='HKCU:\\Software\\Classes\\CLSID\\{1ED303F4-67E3-4EBA-B5C3-C47E35113987}\\LocalServer32'
for($attempt=0; $attempt -lt 40 -and !(Test-Path $key); $attempt++){Start-Sleep -Milliseconds 100}
Write-Output (Get-Item $key).GetValue('')
Add-Type @'
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("53E31837-6600-4A81-9395-75CFFE746F94"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
public interface IToastProbe {
 void Activate([MarshalAs(UnmanagedType.LPWStr)] string appId, [MarshalAs(UnmanagedType.LPWStr)] string args, IntPtr data, uint count);
}
public static class ToastProbe {
 [DllImport("ole32.dll", PreserveSig=false)]
 static extern void CoCreateInstance(ref Guid clsid, IntPtr outer, uint context, ref Guid iid, [MarshalAs(UnmanagedType.Interface)] out IToastProbe instance);
 public static void Run() {
  var clsid=new Guid("1ED303F4-67E3-4EBA-B5C3-C47E35113987"); var iid=new Guid("53E31837-6600-4A81-9395-75CFFE746F94"); IToastProbe obj;
  CoCreateInstance(ref clsid, IntPtr.Zero, 4, ref iid, out obj);
  try { obj.Activate("com.traderapp.desktop.test", "type=click&tag=expired-notification-test", IntPtr.Zero, 0); }
  finally { Marshal.ReleaseComObject(obj); }
 }
}
'@
[ToastProbe]::Run()
`);
  const result = await exec('powershell.exe', ['-NoProfile', '-NonInteractive', '-File', probe], { windowsHide: true, timeout: 60000 });
  assert.ok(result.stdout.toLowerCase().includes(executablePath.toLowerCase()));
  await page.getByRole('heading', { level: 1, name: 'Анализ', exact: true }).waitFor();
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible()), true);
  assert.deepEqual(await readFile(installedShortcut).catch(() => null), before, 'Testing must not rewrite the installed app shortcut');
  console.log('Native Windows COM toast activation passed: correct EXE/CLSID, restored hidden window, Analysis opened without a live Notification object; installed shortcut unchanged.');
} finally {
  if (app) await app.close();
  assert.equal(path.dirname(profile), os.tmpdir());
  assert.ok(path.basename(profile).startsWith('traderapp-toast-check-'));
  await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}

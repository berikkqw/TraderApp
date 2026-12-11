# Historical documentation

Archived on 24 October 2026. Earlier behavior may be superseded by version 0.6.22. See ../README.md for current documentation.

# TraderApp 0.6.6 — Windows installation handoff

## Notification activation fix in 0.6.6

Installed, development, and isolated-test runs now have separate application names,
AppUserModelIDs and toast activator CLSIDs. Earlier development/test runs could
replace the installed Start Menu/COM registration and launch bare electron.exe
when an Action Center notification was clicked. Startup repairs this application's
shortcut and per-user COM keys before initializing notifications. A global activation
handler restores the Analysis page even after the original toast object is gone.

Install `release/TraderApp-0.6.6-x64-Setup.exe` after quitting the app through its
tray menu. Dismiss old TraderApp notifications, then use Test notification in the
updated app; historical notifications can retain the old activator identity.
The installer is unsigned. Account data is retained.

Regression checks: `npm test -- electron/windows-identity.test.ts electron/desktop-background.test.ts`,
`npm run test:packaged`, and `node scripts/notification-activation-smoke.mjs`.
The latter uses Windows COM activation with a temporary profile and verifies the
production shortcut is unchanged. Electron 44's native shortcut helper reads
ProductName from the executable, not `app.setName()`: ordinary isolated runs therefore
disable native notification initialization. The opt-in native test uses a disposable
EXE copy with ProductName `TraderApp Test`, along with its own CLSID and shortcut.

## Taskbar identity fix in 0.6.5

Windows windows now explicitly use the TraderApp icon, AppUserModelID and
TraderApp.exe relaunch target. The shell icon is included as a real file outside
ASAR so pinned shortcuts can resolve it. Build, lint and the packaged smoke test
passed, including the packaged executable name and icon readability.

Update with `release/TraderApp-0.6.5-x64-Setup.exe`, then launch the installed
TraderApp shortcut. If an old Electron shortcut is pinned to the taskbar, unpin
that old shortcut and pin the installed TraderApp instead. `npm start` remains a
development launch through Electron and is not the installed application.

The 0.6.5 local-test installer is unsigned, with the same distribution limitations
as 0.6.4 below.

The source changes for system tray monitoring and native notifications are ready.
An **unsigned local-test Setup 0.6.4** was built on 2026-10-22 at
`release/TraderApp-0.6.4-x64-Setup.exe` after the owner reported changing their
Windows Smart App Control setting. No Windows security settings were changed by
the build. This is not a signed public release and other PCs may still block it.
The production `package:win` command continues to require trusted code signing.

Validation: production build, lint, all 1,849 unit tests, and the packaged-app
smoke test passed (isolated temporary profile). The installer wizard itself has
not been run against the owner's installed application. A SHA-256 file accompanies
the Setup; a checksum is not a digital signature.

To install this local test build: exit TraderApp through its tray menu, open the
Setup, select the installation directory, and finish the wizard. Existing app data
is retained; do not delete `%APPDATA%/TraderApp` when updating.

## Why 0.6.3 did not install

Windows Code Integrity Operational event **3077**, 2026-10-21 17:10:12 local time,
blocked `Downloads/TraderApp-0.6.3-x64-Setup.exe`: it did not meet the Enterprise
signing-level requirements. Policy ID: `{0283ac0f-fff1-49ae-ada1-8a933130cad6}`.
The same policy also blocked the release-directory copy at 17:08:20.
No usable code-signing certificate with a private key was found in the current
user/machine certificate stores. Rebuilding another unsigned Setup does not
resolve this policy requirement. Do not disable the policy or rename/copy
executables to evade enforcement.

## For the administrator or trusted build operator

1. Use an approved Windows x64 build computer with Node >=22.16.
2. Configure the organization's approved code-signing identity using the
   certificate store (`win.signtoolOptions.certificateSha1` in electron-builder.cjs)
   or electron-builder's `WIN_CSC_LINK` / `CSC_LINK` and
   corresponding password environment variable in the build secret store.
   Do not paste passwords, keys or certificate contents into chat or the repository.
3. Run `npm ci`, `npm test`, `npm run lint`, `npm run build`.
4. Run `npm run test:background` (isolated synthetic market data; native toast
   rendering is mocked), then `npm run package:win`. Packaging now refuses to
   silently produce an unsigned release and verifies Authenticode signatures
   of the final Setup, app executable and elevation helper.
5. Approve/sign the release verification PowerShell script under the organization's
   script policy as necessary; do not bypass that policy. On an approved test PC,
   run `npm run test:packaged` and install the Setup.
   A valid signature alone does not guarantee this device's policy permits it;
   the administrator must approve the publisher/deployment route.
6. In the installer choose the existing installation location, or select a
   different folder. Program Files installation may require administrator consent.
   Exit TraderApp through its tray menu before updating. Keep the profile in
   `%APPDATA%/TraderApp`; do not delete it. The installer is configured to retain it.
7. Test Analysis → Windows notifications → Test notification. Close with ×,
   verify the icon remains beside the clock, and restore from that icon. Windows
   Do Not Disturb or notification preferences can suppress banners even if the
   app submitted a notification successfully.

Expected signed release: `release/TraderApp-0.6.5-x64-Setup.exe`, with `.sha256`.
`package:dir` produces a development artifact, not an approved installer.

## Background behavior

The close button hides the existing window, keeping its subscriptions and analysis
worker alive (`backgroundThrottling: false`). The tray has Open, Signals, Windows
notifications, Test notification and Quit completely, localized in RU/KK/EN.
Launching TraderApp a second time restores the existing window. Signal notifications
use only newly committed archive events, group strategies by stage, and suppress
stale events/retries. Clicking a notification opens Analysis. Sound uses the existing
bell/volume setting; native toasts are silent to prevent duplicate chimes.

An awake computer and working internet/data provider are required. Full quit,
shutdown and sleep stop monitoring. Resume refreshes candle subscriptions. There
is no Windows service or automatic startup registration. Renderer failure displays
a recovery notification; reopening the window reloads its renderer. If tray creation
fails, the window is not hidden with no way back.

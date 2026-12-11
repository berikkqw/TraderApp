# TraderApp 0.6.25 installation

Full illustrated-by-workflow instructions, connection steps and troubleshooting are in
the [Russian and English Word manuals](docs/README.md).

## Windows user installation

1. Obtain `TraderApp-0.6.25-x64-Setup.exe` from a trusted distribution.
2. Back up existing data. Fully quit TraderApp through its tray menu.
3. Run Setup for the current Windows user, select the destination and finish installation.
4. Launch the TraderApp desktop or Start menu shortcut. Node.js/npm are not required.
5. Set language/theme, then create a manual account or configure a read-only connection.
6. Verify account identity, currency, snapshot time and data coverage before relying on results.

The existing local-test installer is unsigned. Windows Smart App Control can block it;
administrator privileges do not provide a publisher signature. Use a properly signed release
for trusted distribution. Do not disable Windows security as an installation prerequisite.
The accompanying SHA256 verifies file consistency, not publisher trust.

## Updates and backups

There is no automatic updater. Quit fully, copy the whole `%APPDATA%\TraderApp` folder,
then install a compatible newer release. Normal uninstall retains user data. Preserve
SQLite, any remaining WAL/SHM files, screenshots, attachments and settings together.
Do not open an upgraded database in an older release without its compatible backup.
Secrets may need re-entering after moving to another computer or Windows user.

## Correct shortcut and notifications

Launch TraderApp.exe through the installed shortcut, not `node_modules/electron/dist/electron.exe`.
If an old Electron taskbar pin remains, unpin it and pin the installed TraderApp window.
Dismiss old notifications and test a new notification from the app's sound/notification panel.
Closing the window can leave background monitoring in the tray; sleep or full exit stops it.

## Optional components

- Binance/Bybit: supported read-only credentials and provider access.
- Forex analysis: Twelve Data key with sufficient quota.
- Local MT5: 64-bit MT5, supported 64-bit Python and the MetaTrader5 package.
- MetaApi: token, region and ready cloud account, or consent-based cloud provisioning.
- Free local assistant: Ollama, local model, supported Python and Whisper voice model.
- Telegram: bot token plus a channel where that bot has posting rights.

Keys and tokens belong only in the app or official provider tools, never in screenshots or public docs.
For current step-by-step instructions use the manuals. Earlier installation incident notes are
preserved in [the historical handoff](docs/history/INSTALLATION-history.md).

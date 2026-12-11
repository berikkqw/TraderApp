# TraderApp 0.6.26

A local Windows trading journal, read-only account viewer and candle-analysis workspace.

**Author:** Калдарбек Берик Муратулы / Kaldarbek Berik Muratuly  
**Documentation date:** 25 October 2026

## Documentation

- [Лаборатория №1 — TraderApp мақсаты, архитектурасы және ER схемасы](docs/lab-01.html)
- [Kazakh, Russian and English manuals and separate application reports](docs/README.md)
- [Licensing, activation and owner key backup](docs/LICENSING.md)
- [Installation and update guide](INSTALLATION.md)
- [Historical release notes](docs/history/README-history.md)

The Word manuals and separate application reports describe 0.6.25 in Kazakh,
Russian and English, including the H1 to M5 preset and photo archive gallery.
The 0.6.26 licensing supplement describes device activation, issuer commands,
offline limitations and the code-signing requirement for distribution.

## Current features

- USD-M paper bot in Settings: separate 20 USDT simulation, ICT + SMC H1/M5, one position, fixed risk limits and its own persistent journal. [Simulation assumptions and controls](docs/PAPER_BOT.html). No exchange orders are sent. This bot uses public USD-M candles; existing crypto watch cards continue to use Spot candles.
- Archive and journal open with chart-photo cards: WIN/LOSS/BE, realised P&L with its currency, R multiple where known, closing date, strategy and account. Table view remains available.
- The gallery calendar counts the entire filtered archive, independently of pagination, using the configured session UTC offset. Click a trade to open its details; “More” shows that day's matching trades.
- Add a photo from an archive card or the trade detail, choose the chart screenshot in the existing review form and save. Photos are manually attached; Binance does not supply chart screenshots. Closed trades appear in the archive; planned trades can already include a photo before entry.

- Bottom navigation groups: Overview, Markets, Planning and Review, with section tabs.
- Separate manual, demo and prop accounts, cash movements, recorded trades and payout cycles.
- Read-only Binance Spot and USD-M, Bybit, local MT5, MetaApi and statement imports.
- Per-account and per-currency results; realised P&L, turnover, fees and funding are distinct.
- Up to four crypto and four Forex watch cards; SNR, SMC, ICT 1 and ICT 2 analysis.
- ICT 1 / SMC: zones must agree with the closed higher-timeframe structure; neutral bias blocks entry.
- Identical ICT + SMC Telegram entries are combined; signal prices show estimated net R:R using calculator cost assumptions.
- Separate ICT + SMC H1 → M5 preset: choose it on a watch card; H1 bias/zone and three closed M5 confirmation stages. The old M15 → M1 mode remains selectable.
- H1/M5 preset waits up to 24 M5 bars (2 hours); an entry reference lasts 3 M5 bars (15 minutes). TP remains gross 2R; cost estimates warn but do not automatically block alerts.
- ICT 2: closed H4/H1 direction agreement, M15 zone and M5 entry confirmation.
- Strict new 3/3 entry alerts with sound, Windows notifications and optional Telegram delivery.
- Signal-linked USD-M sizing with fees, slippage/funding reserves, margin and quantity filters.
- Account protection: daily loss latches, freshness checks, open position risk, signal validity and actual execution associations.
- Daily plans, frozen strategy checklists, trade preparation, review archive, diary and calendar.
- Local Ollama/Whisper assistant, optional cloud provider, microphone consent and confirmed limited actions.
- RU, EN and KK interfaces with night, day and system themes.

## Important data boundaries

No exchange order placement, cancellation, withdrawal or leverage modification is implemented.
Crypto analysis uses **Binance Spot candles**, even when a private USD-M account is connected.
Forex analysis uses **Twelve Data** and its quotas. FRED daily series in the market overview
are different data. API failures or incomplete history must not be interpreted as zero balances.
Account protection pauses TraderApp entry alerts; it cannot prevent orders in external terminals.
Background monitoring requires an awake, online computer with the application running.
Closing to the tray is supported; a full quit stops monitoring.

## Development

Requirements: Node.js >=22.16.0 and npm. Optional local integrations require their own components.

```powershell
npm ci
npm run dev
```

```powershell
npm test
npm run lint
npm run build
npm run test:smoke
npm run test:background
npm run test:packaged
```

Run checks appropriate to the changed module. Live provider access is not proven by fixture tests.
Keep development/test profiles separate from the installed application's user data.

## Windows packaging

```powershell
npm run icons
npm run package:dir
npm run package:win
```

`package:win` requires trusted signing configuration and verifies the resulting release.
The local 0.6.24 Setup is unsigned and can be blocked by Windows; a checksum is
not a digital signature. A new brand resource requires a rebuild to reach an installed app.
Do not distribute secrets, development databases or private user files in a release.

## Data and backup

The installed profile is normally `%APPDATA%\TraderApp`, with SQLite, attachments and preferences.
Quit fully before copying the whole folder. Retain a compatible backup before upgrades.
Encrypted secrets may require reconnection on another Windows account or computer.

## Source map

`src/` contains the UI; `shared/` domain types; `electron/` the main process, database,
adapters and IPC; `scripts/` checks and build helpers; `branding/` original artwork;
`build-resources/` packaging icons; `docs/` current Word documents and their source.

Historical implementation notes remain available under `docs/history/` and may describe
superseded navigation, providers, notification predicates or installer versions.

# Historical documentation

Archived on 24 October 2026. Earlier behavior may be superseded by version 0.6.22. See ../README.md for current documentation.

# TraderApp

### 0.6.21: signal-linked USD-M risk calculator

Binance USDT signal Entry/TP/SL rows now include a calculator icon (ICT 1, ICT 2,
SMC/SNR analysis and archive). Prices and direction prefill from the signal; they
remain editable for actual futures execution. Planning → Calculator also has a
USD-M Futures tab. Deposit, risk %, leverage and cost assumptions persist locally.

Linear USDT sizing uses exact decimal fractions and rounds quantity down. Risk
includes both execution fees, adverse exit slippage and a total funding cost
reserve. Free margin caps position size; minimum quantity/notional violations
produce no tradable quantity. Results show coin quantity (copyable), notional,
initial margin, net SL loss, net TP P&L, fee breakdown and net reward/risk.

Fee defaults are examples, not an account-specific Binance tariff. Exchange
quantity steps and minimums are manual inputs; absent limits are explicitly
marked as an estimate. Blank free margin assumes the entered deposit is available.
This is a calculation, not a live account risk limit or an execution guarantee;
it does not place orders or change signal/Telegram eligibility.

### 0.6.20: compact account cards

Overview account selectors use small, consistent cards for manual, prop and exchange
accounts. Spot and USD-M balances remain separate; zero-value assets no longer fill
the cards. Display values are rounded, with exact balances available on hover.
Additional nonzero currencies have a +N indicator rather than being summed together.
Turnover and complete per-currency statistics remain in the selected account view.
Sync/prop warnings stay visible as tooltip-equipped warning icons.

### 0.6.19: copy prices and Telegram channel signals

Entry, TP and SL now have individual copy buttons in analysis cards, ICT 2,
analysis details and the signal archive. The clipboard receives just the numeric
price, including expanded notation for very small crypto prices.

Telegram is configured from Settings or the paper-plane icon in Analysis. Create
a bot with @BotFather (/newbot), add it to your channel as an administrator with
permission to post, then enter its token and @channel_name (or private -100… ID)
in TraderApp. Verify and save checks the bot identity, channel type and posting
rights without sending a message. Tokens are encrypted by Electron safeStorage
and never returned to the renderer. Only the official api.telegram.org host is used.
Reference: https://core.telegram.org/bots/features#botfather and
https://core.telegram.org/bots/api#sendmessage.

Only newly archived, fresh entries passing the shared strict 3/3 predicate are
queued: ordered zone touch, liquidity sweep and structure confirmation with valid
Entry/SL/TP. No zone/sweep alerts or archive backfill. The app must be running
(including in the tray), online and receiving market data; this is not a hosted bot.
Each message includes symbol, side, strategy, timeframes, prices and UTC close time.
SQLite delivery IDs survive restart. Telegram 429 delays apply to the whole queue;
expired entries are discarded. Ambiguous network failures and interrupted sends
are marked unknown and are not resent automatically, to avoid duplicate posts.
Changing configuration cancels pending old-destination messages. Pausing/removing
the connection leaves the signal archive intact. Tests use synthetic Telegram
responses and do not post to a real channel.

### 0.6.18: four crypto and four Forex signal cards

The analysis watchlist now has independent capacities of four crypto and four Forex
cards. Existing selections and confirmation timeframes are preserved, including all
eight cards after restart. Compact counters show each market's usage. Every card
uses the existing confirmation and background monitoring pipeline; sound still
requires a fully confirmed entry and fresh data. Provider quotas remain enforced.

### 0.6.17: separate account statistics in Overview

Overview cards and its account selector now include exchange connections as well as
manual/broker journal accounts. Each account has its own period-filtered statistics;
USD, USDT and other currencies are never combined. Selecting a manual account opens
the existing journal charts and its cash movements. Selecting Binance opens separate
Spot/USD-M turnover, commission, daily charts, balances and current positions.
USD-M net trading P&L uses REALIZED_PNL + COMMISSION + FUNDING_FEE from the income
ledger. Transfers and other income remain separate. Execution P&L/fees are not added
again. Positive/negative realization shares include partial closes and are explicitly
labelled before fees; they are not a reconstructed round-trip position win rate.
Spot and Bybit do not invent closed-position P&L from fills or sale proceeds.

Migration 22 preserves the previously cached USD-M income and subsequent syncs
upsert it by connection/type/id. Older imported income survives rolling sync windows.
Statistics are labelled as imported history; missing historical API coverage is not
presented as a complete account lifetime. `node scripts/portfolio-smoke.mjs` verifies
separate synthetic accounts, account selection, charts, and Spot/USD-M differences.

### 0.6.16: Binance USD-M connection diagnostics

USD-M authentication failures are shown beside the connection button and retained
when navigating away or refreshing Spot. The previous Spot snapshot is preserved;
an inaccessible Futures wallet is never displayed as an empty wallet. Update API key
opens the existing connection with Spot and USD-M selected. Verification reads both
USD-M account balances and open positions before reporting success, and changing
the selected markets invalidates verification. Requests remain GET-only.

Binance `-2015` can mean a key, IP restriction or permission issue. A key created
before opening the Futures wallet may need replacement, as described in
[Binance's authentication guide](https://www.binance.com/en/academy/articles/understanding-the-binance-invalid-api-key-2015-error).
Use a read-only HMAC key; enter it only in the application. Software updates cannot
grant Binance account permissions. Portfolio Margin is not supported by this adapter.
The exchange smoke test covers a working Spot key with rejected USD-M access,
persistent inline diagnostics, key replacement and verified balance/position display.

### Forex request limits

Analysis cards show provider errors on the front, including exhausted daily credits,
rate limits and subscription restrictions. Twelve Data JSON error codes are handled
even when HTTP status is 200. Forex polling refreshes after the selected candle
closes, not every minute for every timeframe. Daily-limit responses pause that feed
until 00:00 UTC; transient failures back off and key/access errors wait for a settings
change or manual retry. Analysis no longer starts a second retry loop for feed errors.
Saving a key refreshes the Forex cards automatically. M1 confirmation still needs
minute data: these changes reduce consumption but cannot make a free quota unlimited.

### Assistant microphone and local response repair

Press **Speak** and accept the app's microphone permission dialog. Permission is
requested once per app session and again when switching between local and cloud
recognition. The dialog explains where audio is processed. Choose the actual input
device in the chat; a live meter shows whether it receives sound. Press **Finish
recording**, review the recognized text, then send. Permission-dialog focus changes
no longer cancel the request. Denied access, a disconnected/busy device, silent input
and unrecognized speech have separate messages; the Windows settings button opens
the microphone privacy page. Windows desktop microphone permission is still required.
Name listening remains separately opt-in and starts paused.

Ollama now has a bounded valid-JSON context, an 8K context window and room to finish
its answer/schema. Token-limited responses are rejected before storing text or
creating actions. A vague request to write a plan cannot silently navigate instead.
Small local models can still misstate trading concepts; review their explanations.
`node scripts/assistant-smoke.mjs` tests permission denial, focus, input level,
silence, recording and wake-name behavior using fake audio. The opt-in
`node scripts/local-assistant-check.mjs` uses installed Ollama/Whisper with synthetic
audio from `.artifacts/local-voice.webm` and an isolated in-memory database; it does
not record the microphone or alter trading data. Build with `npm run build` and
fully restart the workspace app to load main-process changes.

### 0.6.4: tray monitoring and Windows notifications

Closing the window now keeps the existing analysis worker and market subscriptions
running behind the tray icon beside the clock. Restore by clicking the icon; choose
Quit completely to stop. A second launch restores the first window. On resume from
sleep, monitored cards refresh their feeds. Sleep, shutdown and full quit stop signals.

Analysis includes a Windows notifications toggle and Test notification. New archived
zone/sweep/entry events produce localized native notifications; clicking opens Analysis.
Duplicate retries and stale history do not produce repeated notifications. Sound keeps
using the separate bell/volume controls. Windows permissions/Do Not Disturb can prevent
display, so the UI distinguishes sending a test from verified delivery.

**Installation:** the previous unsigned 0.6.3 Setup was blocked by this PC's Windows
Code Integrity signing policy. `npm run package:win` now requires a code-signing
identity, enforces signing and checks the resulting signatures. No install-ready
0.6.4 Setup is claimed without that step. See [INSTALLATION.md](INSTALLATION.md) for
the administrator handoff, error evidence and approved build/deployment checklist.

Verification: `npm test`, `npm run lint`, `npm run build`, then
`npm run test:background`. The last test uses synthetic candles and the real Electron
tray/hidden window/worker, with native notification display mocked. On a permitted
packaged build, also run `npm run test:packaged` and verify actual notification banners.

## Free local AI and voice

The assistant can now run without a paid AI API: **Ollama + local Whisper + installed Windows voices**. Open Assistant → Settings → Free local assistant. Install Python 3.13 x64 (with launcher) and [Ollama](https://docs.ollama.com/windows), then start Ollama. In the app, download Qwen3 4B (~2.5 GB), install the voice engine and download `small` (~500 MB) or `base` (~150 MB). Choose the installed chat model and press **Use free local mode**. Downloads show progress, are cancellable and can be retried. Alternatively, `npm run setup:local-ai` installs voice dependencies/models and pulls Qwen3 4B when Ollama is available. `node scripts/setup-local-ai.mjs --chat-only` downloads only the chat model. No account or payment is needed for these local models.

The isolated Python environment and models live in `%APPDATA%/TraderApp/local-ai` (or under `TRADERAPP_USER_DATA`). [faster-whisper](https://github.com/SYSTRAN/faster-whisper) runs on CPU with int8; CUDA and a separate FFmpeg installation are unnecessary. Initial package/model downloads need internet and several GB of disk space. Audio recognition afterwards uses local files only; no audio files or transcripts are logged by the bridge. Ollama's local model listing excludes cloud-tagged models; local voice never falls back to a paid API. Existing OpenAI support remains explicitly selectable.

On this computer, Python 3.13, Ollama, Whisper `small` and the SHA-256-verified official Qwen3 4B GGUF are installed. The imported chat model is named `qwen3:4b-local`; the existing profile is configured to use it, with a database backup made first. Qwen chat uses constrained JSON and the same validated action-preview/confirmation flow. Replies are limited to 800 characters to avoid repeated text exhausting the laptop's response budget; ask follow-up questions for more detail. Local model answers, especially Kazakh terminology, still need review. Installed speaking voices are Russian and English; no Kazakh Windows voice was found. A synthetic voice recording, English/Kazakh calendar drafts, cancellation, and a daily-plan draft/confirmation were exercised against the actual local engines without cloud AI calls.

The assistant receives the same glossary and matching mini-course lessons as the Strategies page (`shared/strategyEducation.ts`). This improved the actual-model FVG definition test, but a Kazakh entry-condition explanation still contained inaccurate wording. These are not validated trade recommendations: the deterministic strategy checklist/entry monitor and the course remain the reference. Local generation does not guarantee correct financial reasoning. Final validation: build and lint passed; 1,804 unit tests across 82 files passed. The optional real-engine check is `node scripts/local-ai-smoke.mjs --gguf`; it verifies voice and action mechanics and prints the educational response for human review.

Set your own name/skin in Character & voice, enable microphone access, choose recognition language and installed speaking voice, and separately enable name listening. Click Start name listening in chat; it remains active across app pages, pauses while answering and ends after 30 minutes or an error. This is speech transcription followed by name detection, not a dedicated wake-word chip. Local CPU recognition may take seconds and can mishear words. Review calendar/plan drafts before confirming. Kazakh voice output requires an installed compatible Windows voice; recognition supports Kazakh independently. Existing account integrations and signal archives are preserved. The assistant explains available app data; it does not independently fetch news, operate every setting, place orders or guarantee trading outcomes.

`electron/local-ai.ts` owns fixed-path setup, the persistent subprocess, bounded JSON, cancellation and idle cleanup; `electron/voice-bridge/bridge.py` performs local recognition. Setup errors are visible and can be retried. Models are disposable downloads; back up the TraderApp database as before. Building this source does not replace an installed copy. Use `Start-TraderApp.cmd` in this workspace for the normal development launch of the built app. An earlier unsigned build was blocked by Windows Device Guard (event 3077). A subsequent standard `npm run package:win` completed on 2026-10-21 and produced `release/TraderApp-0.6.2-x64-Setup.exe`; its packaged app passed an isolated launch, SQLite, assistant settings and IPC check. No Windows policy was changed. The installer remains unsigned; environments requiring signed applications still need an approved signing/deployment route.

Windows-first desktop trading workspace. Steps 1–10 provide the app shell, Russian/Kazakh localization, Accounts, read-only XM/MT5 synchronization, statement import, the Lot Calculator, Strategies, Daily Plan with pre-trade validation and broker linking, the Trade Archive with mistake analytics, Journal, Calendar with manual economic news, Trading Charts, a Market Analysis Assistant with background backtesting, and a Windows installer.

## Requirements

- Node.js **22.16+** (Node 24 LTS recommended) and npm
- Windows x64 is the primary target; installation needs internet access to npm and Electron's GitHub releases.
- `better-sqlite3` 13 includes N-API binaries for Windows x64/arm64. No Electron ABI rebuild or C++ compiler is needed on these platforms. Other platforms without a supplied binary require native build tools.

## Install and run

```powershell
npm install
npm run dev
```

`npm install` downloads Electron through the project's `postinstall` hook. For subsequent installs using the committed lockfile, use `npm ci`.

`npm run dev` compiles the Electron main/preload code, starts Vite on `127.0.0.1:5173`, and opens the desktop app. The renderer hot reloads; restart the command after changing Electron or shared code. Port 5173 must be free. Closing Electron or pressing Ctrl+C stops both development processes.

Open **Настройки → Язык приложения** or use RU/KK in the top bar to switch between Russian and Kazakh. The selection is saved immediately and restored on restart. The top bar and Settings offer **Night / Day / System** themes; Night is the default.

## Build and test

```powershell
npm run build
npm start
npm test
npm run lint
```

`npm run build` checks TypeScript and produces renderer/worker assets in `dist/` and main/preload code in `dist-electron/`. `npm start` opens that build. `npm run lint` checks TypeScript/JavaScript with ESLint and fails on warnings. Windows installer commands are below.

`npm test` runs Vitest once. Tests cover migrations/upgrades, settings, account and cash CRUD, exact balance arithmetic, chronological curves, separate currency/type totals, foreign-key ownership, seed persistence, store recovery/concurrency, mocked MT5 protocol/sync, credential storage boundaries, statement/deal mapping, lot sizing, instrument specifications, strategy CRUD/cloning, historical rule preservation, planning/matching, archive queries/export, mistake analytics, sessions, analyzer patterns, causal backtesting, estimate cohorts, worker/cache lifecycle and translation coverage.

After building, an additional desktop check is available:

```powershell
npm run test:smoke
```

It launches Electron with isolated temporary data folders, visits all twelve pages, switches RU/KK, checks account/cash create-edit-delete confirmations and cancellation, verifies totals and restart persistence, and saves screenshots to `.artifacts/`. Calculator checks cover account prefills, both risk modes, conversion, validation, editable specifications, and saved values after restarting. Charts and Analysis use synthetic market fixtures, including real bundled-worker execution, strategy context cards, closed-candle updates, cache reuse and API-key fallback. It does not change your normal app database. To check the Vite renderer too, run `npm run dev` in one terminal and run this in another (the dedicated Analysis smoke always checks the production file build):

```powershell
$env:VITE_DEV_SERVER_URL = 'http://127.0.0.1:5173'
npm run test:smoke
Remove-Item Env:VITE_DEV_SERVER_URL
```

## Design system & theming

The refreshed blue/violet interface uses an auto-hidden icon rail (hover or keyboard focus to expand, Escape to dismiss, pin to keep open), a shared account/range selector, session clock and a new **Overview** landing page. Overview reads a transactionally consistent SQLite projection through `dashboard:snapshot`; it does not write trades or change trading, validation or synchronization rules. Charts and totals use saved data, with loading/empty/error states. Money stays separated by currency. The P&L curve is realized closed-trade P&L, excluding deposits and floating broker equity. Strategy donut wedges show absolute net-P&L shares, with signed amounts alongside them. Discipline counts cover executed trades. Today’s plan remains explicitly tied to today and the existing Daily Plan safety ledger, including broker partial realizations; historical dashboard periods use the configured session UTC offset.

Tokens live in `src/style.css`: `data-theme="night"` and `data-theme="day"` provide surfaces, foregrounds, semantic accents and chart colors. Tailwind utilities and canvas/SVG code consume the same `--color-*` / `--chart-*` variables. Small text uses contrast-adjusted foreground accents; dimmer tokens are decorative. Inter Variable and JetBrains Mono are bundled from local font packages, including Cyrillic glyphs; there is no font CDN. Lucide provides icons. Motion respects `prefers-reduced-motion`.

The theme preference is saved through the existing settings IPC. Legacy `dark` values normalize to Night without changing the database schema. Main chooses the initial window background, preload applies the persisted theme before paint, and the window is shown when ready. System follows OS changes. Lightweight Charts receives new options without replacing its canvas or reloading candles.

Reusable components are exported from `src/components/ui`: Card/HUD corners, KPI/Sparkline/Donut/Gauge/ProgressBarRow, themed Recharts wrappers, form controls, tabs, status/live indicators, tables, modal/drawer, toast, tooltip, empty states and skeletons. See [component usage](src/components/ui/README.md). Tables support client sorting and virtualize more than 500 rows; existing server pagination remains in place. Dashboard responses bound chart series to 120 points, sparklines to 24 points, and ranked strategy/mistake lists to eight entries; total metrics still use the full filtered range.

To add a component, export it from the UI barrel, use semantic tokens rather than literal palettes, include keyboard/empty/loading states, and demonstrate it in `src/features/design/DesignPage.tsx`. Add RU/KK strings through `src/i18n/resources.ts`. To add a theme, define the complete token set, extend the settings preference validator/resolver and selectors, and verify persistence/startup as well as canvas options. **`/design` or `#/design` is development-only** and shows every component in both themes with clearly labeled demo data; it is excluded from the production build.

After building, `node scripts/design-smoke.mjs` checks seeded dashboard data, every module in both themes, RU/KK, responsive windows, theme persistence and System behavior using isolated temporary data. `node scripts/charts-smoke.mjs` also verifies that a theme switch keeps the same canvas and does not fetch data or open another market-data subscription. `node scripts/design-gallery-smoke.mjs` checks the dev-only component gallery, 620-row table virtualization, keyboard focus, local fonts and text contrast; it starts its own temporary Vite server and requires port 5173 to be free.

## Windows installer

On Windows x64, after installing dependencies:

```powershell
npm run package:win
```

This compiles the app and creates `release/TraderApp-0.5.0-x64-Setup.exe` using electron-builder/NSIS. Run that file to install. The assisted installer offers current-user or all-users installation, an installation folder and shortcuts. Choose **all users** for `C:\Program Files\TraderApp` (Windows administrator approval is required), or current user for a user-writable folder. It retains `%APPDATA%/TraderApp` on uninstall. It does not launch the application automatically after installation. Node/npm are development tools and are not needed to run the installed desktop app. Python and a local MT5 terminal are needed only for the optional local bridge. MetaApi Cloud, Binance and Bybit connections need neither.

For an unpacked build and its isolated packaged-runtime checks:

```powershell
npm run package:dir
npm run test:packaged
```

The executable is `release/win-unpacked/TraderApp.exe`. Packaging includes only built application code, production dependencies and icon assets. Native SQLite binaries and the read-only Python bridge are unpacked beside `app.asar`, so the system Python process can open the bridge script. Build downloads require access to npm, Electron releases and electron-builder helper binaries. Artifacts are local; these commands never publish a release.

This development installer is **unsigned**. Windows may show an unknown-publisher warning; code signing and release distribution remain follow-up work. `build-resources/` contains a replaceable placeholder icon; `npm run icons` regenerates its ICO/PNG assets. No automatic updater is configured.

Verification on 2026-10-14 (0.2.0): production build, all 1,416 unit tests and lint with zero warnings passed. All ten feature desktop suites passed, plus the PRISM all-page theme/responsive checks and development component-gallery checks. The final packaged Windows app passed ASAR startup, real Analysis worker/CSP, all three analyzers, SQLite migrations/persistence, preload isolation, RU/KK and unpacked MT5/native SQLite checks. NSIS produced the unsigned Windows installer successfully.

## Structure

- `electron/main.ts`: app lifecycle and isolated desktop window
- `electron/preload.cts`: sandbox-compatible CommonJS bridge with allowed channels
- `electron/ipc/`: typed main-process handler helper and feature handlers, including planning, archive, mistakes and session settings
- `electron/db.ts`, `electron/settings.ts`, `electron/accounts.ts`, `electron/instruments.ts`, `electron/strategies.ts`, `electron/trade-plans.ts`, `electron/archive.ts`, `electron/mistakes.ts`, `electron/migrations/`: SQLite repositories and ordered migrations
- `shared/`: IPC contract, settings types, and runtime payload validation
- `src/features/`, `src/components/`, `src/store/`, `src/i18n/`: React UI, Zustand state, and RU/KK translation files
- `src/domain/`: pure balances, sizing, trade matching/validation, sessions, performance and mistake statistics (no React/Electron)
- `src/domain/analyzers/`, `analyzerRegistry.ts`, `backtester.ts`, `marketAnalysis.ts`: deterministic patterns, simulation, same-setup statistics and estimate logic
- `src/features/analysis/analysis.worker.ts`, `analysisClient.ts`, `useAnalysis.ts`: background job execution, cancellation and bounded renderer-lifetime cache
- `electron/market-data/`: main-process provider interface, Binance transport and the explicit Forex stub
- `electron-builder.cjs`, `build-resources/`, `scripts/`: Windows packaging, placeholder branding and verification utilities

## Data and IPC

The database is stored at `%APPDATA%/TraderApp/traderapp.sqlite` on Windows (Electron's application-data folder on other platforms). WAL and foreign keys are enabled. `TRADERAPP_USER_DATA` can override the containing folder for isolated development/testing.

Only Electron main opens SQLite. The renderer calls the typed API exposed by the preload:

```ts
const settings = await window.desktop.invoke('settings:get', undefined);
await window.desktop.invoke('settings:set', { key: 'language', value: 'kk' });
```

The preload allows only declared channels; main validates the sender and all mutation payloads. Context isolation and renderer sandboxing are enabled, Node integration is disabled, and navigation/new windows are blocked. The chart's allowlisted TradingView attribution link opens in the system browser. Shared TypeScript types do not replace runtime validation.

Migrations run before the first window opens. `schema_migrations` tracks applied versions. Each migration and its version record commit in one transaction; failures roll back that migration and stop startup. Reopening an up-to-date database applies nothing. Unknown/newer or incomplete migration history is rejected.

## Extending the application

1. Add each new database change in a new numbered file such as `electron/migrations/011_*.ts`, then import it into the ordered registry in `electron/migrations/index.ts`. Keep already-applied migrations unchanged.
2. Define request/response types in `shared/ipc.ts`, add the channel to the preload allowlist, and register a main handler with runtime validation using `handleIpc`.
3. Put feature UI in `src/features/`, state in `src/store/`, and pure calculations/rules in `src/domain/`. Domain code must not import Electron or React.
4. Extend both `src/i18n/ru.json` and `src/i18n/kk.json`; add focused Vitest tests for new behavior.

Future work should reuse `TradeRecord`, the review/link IPC operations, immutable pre-trade rule snapshots, `post_hoc` provenance, the pure aggregation functions, the analyzer registry/backtester, and the market-data provider interface; no sample trades are seeded. Keep broker execution fields owned by sync and account money derived from the realization ledger. Market analysis never grants access to order execution.

## Step 2: Accounts

- Real and Demo have separate tabs, badges, and totals. Different currencies always have separate totals; no currency conversion is implied.
- Account and deposit/withdrawal records support create/edit/delete with confirmation. Deleting an account cascades to its owned history. Currency becomes fixed while transactions or trades exist; changing the opening balance recomputes historical balances.
- Ledger money uses **integer hundredths** in every supported account currency (including JPY and USDT), with two-decimal input/display. Each input is limited to 10,000,000,000.00 currency units. Aggregation uses exact integer arithmetic and rejects overflow.
- Balance = opening balance + deposits − withdrawals + **net closed-trade P&L**. Future cash records are rejected. The Recharts curve shows this recorded/realized balance; floating P&L is excluded. Backdated cash records are supported; the opening point precedes all events. Later trade modules must store net P&L in the account currency in `trades.pnl_minor`.
- Typed channels cover `accounts:list/get/create/update/delete` and `transactions:create/update/delete`. SQLite is accessed exclusively by main-process repositories; the renderer receives typed snapshots.

## Schema summary

Migrations: `001_settings` → `002_schema` → `003_seed_reference_data` → `004_broker_connection` → `005_strategies`. Print live columns, foreign keys, indexes, and seeds from a temporary in-memory database:

```powershell
npm run db:schema
```

| Table | Main fields and relationships |
| --- | --- |
| `accounts` | Name, broker, Real/Demo type, currency, opening balance, timestamps |
| `transactions` | Account FK, deposit/withdrawal, positive amount, event time, note |
| `strategies` | Name, description, markets/timeframes, template identity/localizations, archived flag |
| `strategy_rules` | Strategy FK, rule text/localizations, group, order, required flag |
| `trades` | Account/strategy/instrument FKs, symbol, side, volume, prices, SL/TP, open/closed status, net P&L, original money risk, session, timestamps |
| `trade_rule_checks` | Trade/rule FKs, historical rule text snapshot, checked flag |
| `mistakes` | Stable code, RU/KK names, default flag |
| `trade_mistakes` | Trade/mistake pair, note |
| `journal_entries` | Optional account/trade FKs, date, title, content, mood |
| `daily_plans` | Account FK, unique account/date, plan, review, optional maximum loss |
| `drawings` | Account/optional trade FKs, symbol, timeframe, type, validated JSON |
| `instruments` | Symbol, broker alias, contract/pip specification, quote/value currency, verification status/source/note |
| `settings` | Key/value preferences from step 1 |
| `broker_credentials` | Account FK, safeStorage-encrypted connection bundle; deleted with the account |

`schema_migrations` separately tracks applied versions. Indexes support account/date histories, trade status, strategy rules, journal dates, and chart drawings. Foreign keys cascade owned account/trade records; strategy/rule removal preserves trade history and checklist wording. Ownership checks reject drawings/journal entries linked to another account’s trade. Referenced mistakes are protected from deletion.

Migration 004 extends accounts with source, encrypted broker login/server, identity hash, last-sync time/status/error, opt-in interval, broker balance/equity, position snapshot and mapping warnings. Trades gain source, external ticket/position ID, ticket kind, `needs_review` and review reason. Cash records gain source/external ticket. Unique account/ticket indexes prevent repeated imports, and a unique broker identity prevents connecting the same server/login twice.

## Connecting an XM account

Manual accounts and statement import work without Python or MT5. Live connection needs **Windows**, XM's local **64-bit MT5 terminal**, and **64-bit CPython** (3.12 or 3.13 recommended).

1. Install [XM MT5 for PC](https://www.xm.com/mt5?countryConfiguration=default&gid=515), open it, and log into your XM account once using its exact server name.
2. Install Python and the official MetaTrader5 package in that same Python environment:

   ```powershell
   py -3 -m pip install -r electron/mt5-bridge/requirements.txt
   ```

   Alternatively, `python -m pip install MetaTrader5` installs the package. The committed requirements pin the version used for this bridge. The app tries `py -3`, then `python`. To select a virtual environment or another interpreter, set `TRADERAPP_PYTHON` to the **python.exe path**, without arguments, before starting TraderApp.

3. In **Accounts → Add account → Connect XM (MT5)**, enter the account name, login, exact server, **investor password**, and optional full path to `terminal64.exe`. Test the connection, review the detected account/currency/balances, then confirm. An empty manual account with zero opening balance can be connected; funded accounts keep their ledger and should use a separate broker account.
4. Use **Sync now**, or save an interval of 1–1440 minutes. Zero disables automatic sync. Timers run only while TraderApp is open. Disconnect removes the encrypted password/terminal settings and stops the timer, while preserving history and encrypted account identity for reconnection.

[Investor authorization](https://www.metatrader5.com/en/terminal/help/startworking/authorization) permits viewing the account without trading rights. TraderApp implements no trade placement, modification, or cancellation calls. A terminal permission flag is shown only as a hint, not proof of the password type. Connecting may switch the selected account in the local terminal; reads verify account identity before and after access.

The main process spawns `electron/mt5-bridge/bridge.py` with `shell: false` and exchanges bounded JSON lines over stdin/stdout. Its only commands are `connect`, `account_info`, `positions`, `history_deals`, and `disconnect`. Credentials never appear in process arguments, renderer storage, application logs, or plaintext database fields. The password/path bundle and login/server fields are encrypted with Windows-backed Electron `safeStorage`; saving is rejected if encryption is unavailable. Encryption is tied to the Windows user profile, so a copied database may require reconnecting. MT5 manages its own terminal storage independently.

The UI distinguishes missing Python/package/terminal, authentication errors, disconnected internet/server, timeouts, and account mismatch. Set the optional terminal path when autodetection fails. Keep the terminal connected; each sync reads available history from 1970 onward, retrieves positions and account info, and disconnects the Python adapter. Sessions are serialized because terminals are shared local resources. Oversized responses fail explicitly instead of importing partial data.

**Accounting:** the local curve remains the recorded balance formula. Broker balance/equity are separate timestamped snapshots. Sync imports non-trading balance movements, excludes broker credit from cash balance, and consolidates each position cycle into one trade. Each exit deal contributes money once through `broker_realizations`, so partial realized closes affect the balance while the remaining position is open. Partial closes and reversals allocate entry/exit costs without double counting. Missing opening context is skipped with visible warnings. Incomplete server history, still-open entry fees, or broker-specific adjustments can make the recorded balance differ from the broker snapshot; no synthetic balancing deposit is created. Unmatched imported trades start with `needs_review=1` and can be reviewed on Daily Plan. Manual changes to broker-owned money/type/currency are disabled.

### Importing an MT4/MT5 statement

Select an account, choose **Import statement**, confirm the account currency and the statement's **server UTC offset**, then select HTML/HTM or CSV. Check the preview and skipped-row warnings before confirming. Reports are parsed as inert data; embedded scripts/links are never executed or fetched. UTF-8, UTF-16, and explicitly labeled Windows-1251 HTML are supported, with a 10 MiB file limit. Preview tokens expire after ten minutes.

Supported reports include MT4 closed transactions, MT5 closed-position tables, full-context deal exports with position IDs, and native MT5 deal tables containing nonoverlapping single-entry cycles per symbol (partial exits allowed). ID-less reports with overlapping positions, reversals, close-by deals, or missing openings need a report with more context; ambiguous symbols are skipped with warnings. English and Russian headers are recognized. Floating positions and pending orders are excluded. CSV may use commas, semicolons, or tabs and quoted cells. A minimal closed-trade CSV header is:

```csv
Ticket,Open Time,Type,Volume,Symbol,Open Price,Close Time,Close Price,Commission,Swap,Profit
```

Statement import adds closed trades, not cash records; set the account opening balance and cash history separately. Currency conversion is never inferred. Detected statement currency/account mismatches are rejected, and MT4 order reports cannot be imported into a connected MT5 account. Keep one consistent report style: mixed position aggregates and partial deal exports are rejected when equivalent totals cannot be established. Live MT5 sync can fill missing position IDs for already imported deal tickets. Repeated identical tickets are skipped; conflicting amounts/dates are reported rather than overwritten. See [MetaTrader report documentation](https://www.metatrader5.com/en/terminal/help/trading_advanced/history_report).

### Broker verification without a real account

`npm test` uses mocked bridge outputs and isolated SQLite databases. Python bridge tests use only the standard library and a fake MT5 module:

```powershell
py -3 -m unittest discover -s electron/mt5-bridge -p "test_*.py"
```

`npm run test:smoke` additionally checks real Windows encryption, missing-Python UI, safe HTML import, confirmation/deduplication and restart persistence. It never connects to a real broker. Live XM synchronization still requires validation with your installed MT5 terminal and investor credentials.

## Seed data and XM MT5 specification status

Six default mistakes have Russian and Kazakh names: moved SL, early entry, revenge trade, ignored plan, oversized lot, FOMO. Seeds are applied once and preserve subsequent edits.

The broker preference is **XM, MT5, Kazakhstan**. Exact server and account subtype were not provided. XM documents a Standard forex lot of 100,000 units and a 0.01 minimum/step; these are stored as **references**, not verified user-account settings. Pip value is per one lot, in the **quote currency**, computed as contract size × conventional forex pip size. [XM account specifications](https://www.xm.com/help-center/trading-accounts/are-all-instruments-swap-free-for-ultra-low-account-holders).

| Requested symbol | XM alias | Contract size | Pip size | Pip value / lot | Status |
| --- | --- | ---: | ---: | --- | --- |
| EURUSD | EURUSD | 100,000 EUR | 0.0001 | 10 USD | Standard reference |
| GBPUSD | GBPUSD | 100,000 GBP | 0.0001 | 10 USD | Standard reference |
| USDJPY | USDJPY | 100,000 USD | 0.01 | 1,000 JPY | Standard reference |
| XAUUSD | GOLD | Pending | Pending | Pending | Needs MT5 specification |
| US30 | US30Cash | Pending | Pending | Pending | Needs MT5 specification |
| NAS100 | US100Cash | Pending | Pending | Pending | Needs MT5 specification |
| BTCUSDT | None confirmed | Pending | Pending | Pending | No confirmed XM mapping |

All seven instrument rows exist. Unverified numeric fields are **NULL**, not invented defaults. XM’s public [crypto listing](https://www.xm.com/cryptocurrencies?clickid=fa82329f-1dde-45af-9f88-866a8ee62919) lists **BTCUSD**, which is not interchangeable with BTCUSDT. The [XM metals](https://www.xm.com/precious-metals) and [indices](https://www.xm.com/equity-indices) pages did not expose enough current contract details to verify the user’s MT5 configuration. In the Lot Calculator specification table, enter the values from your account's MT5 **Symbol → Specification**. For a tick-based contract, use tick size as the calculation point size and tick value per lot as its value. Keep both fields on the same price increment and specify the value currency. No instrument data is used for Accounts balance calculations.

## Step 3: Lot Calculator

Choose an account to prefill its balance and currency, or select manual entry. Connected accounts use the last broker balance when available and label its sync time; the calculator does not make broker requests or place trades. Enter a percentage or a fixed money risk, entry, stop loss, and take profit. The side is detected from entry versus stop loss; an explicit Buy/Sell selection also validates that the stop is on the correct side.

The page shows lots, units, stop/target distance, pip/point value, actual money at risk, potential profit, R:R, and a breakdown using the current inputs:

```text
risk budget = balance × risk percent / 100   (or the fixed money amount)
SL distance = |entry − stop loss| / pip size
TP distance = |take profit − entry| / pip size
pip value in account currency = pip value per lot × conversion rate
raw lots = risk budget / (SL distance × pip value in account currency)
lots = floor(raw lots / lot step) × lot step
actual risk = SL distance × pip value in account currency × lots
potential profit = TP distance × pip value in account currency × lots
R:R = TP distance / SL distance
```

For example, a USD 10,000 balance, 1% risk, EURUSD entry 1.1000, SL 1.0950, TP 1.1100, pip size 0.0001, USD 10 pip value, and 0.01 lot step produce a USD 100 budget, 50-pip stop, **0.20 lots**, USD 100 actual risk, USD 200 potential profit, and **1:2 R:R**. These are estimates before spread, commission, swap, slippage, and changes in conversion rates.

If the **pip-value currency** differs from the account currency, enter an explicit rate: **1 pip-value-currency unit = X account-currency units**. USDJPY's reference value is JPY 1,000 per pip per lot; for a USD account at USDJPY 150, enter `1 / 150` as its decimal rate (approximately `0.0066666667`). USD and USDT remain distinct. A pip value already supplied in account currency needs no second conversion. The value per lot is authoritative; contract size supplies the units calculation and does not silently replace a broker's point-value specification.

Open the editable instrument table to save contract size, pip/point size, pip/point value per lot, its currency, minimum lot, and lot step. Updates go through typed `instruments:list` / `instruments:update` IPC to SQLite in main. Runtime validation rejects invalid/zero/nonfinite values; optimistic version checks reject stale edits. Original provenance is retained and local edits are labeled as user-confirmed values. Missing specifications block sizing, reference specifications are labeled, and seeds never overwrite saved edits. Minimum and step constraints follow [MetaTrader's symbol volume properties](https://www.mql5.com/en/book/automation/symbols/symbols_volume).

The reusable API is `calculateLotSize(input)` from `src/domain/lotCalculator.ts`; input/result/error contracts are in `shared/lotCalculator.ts`. A React adapter is available at `src/features/lotCalculator/useLotCalculator.ts`. It accepts decimal strings or finite numbers and returns `{ ok: true, value }` or `{ ok: false, errors }`. Its arithmetic uses exact rational values until the display-number boundary; lot volumes are always rounded **down** to the step. A volume that loses decimal precision when converted to the numeric output type returns `NUMERIC_RANGE`. If the affordable volume is below the minimum, the result has `canTrade: false`, zero lots, and the minimum required risk. The future Trade Entry form must check both `ok` and `value.canTrade`, and may supply an explicit `direction` to validate the stop. The domain module has no React, Electron, or database dependency.

Tests cover EURUSD, USDJPY with conversion, XAUUSD, US30, BTCUSDT, fixed-money risk, rounding boundaries, minimum lots, and invalid prices/specifications. Gold/index/crypto test fixtures are synthetic calculation examples, not verified XM contract specifications.

## Step 4: Strategies

Strategies support create, edit, clone, and confirmed deletion, with markets/timeframes and ordered entry rules. Rules have a required flag and six groups: HTF bias, Structure, Liquidity, Entry trigger, Risk, and Session. Drag rules to reorder them; move buttons provide keyboard access. Editing retains existing rule IDs. Removing a rule or strategy preserves trades and their historical checklist text while clearing the corresponding foreign-key references.

Migration 005 adds metadata, groups, and three protected templates: **Smart Money Concepts (SMC)**, **ICT**, and **SNR (Support/Resistance)**, each with ten RU/KK rules. Clone a template in the current language to customize it; templates cannot be edited or deleted. The checklists are original example plans, drawing on market-structure/FVG topics in [ICT's 2022 mentorship](https://www.youtube.com/watch?v=Bkt8B3kLATQ), [CME's support/resistance concepts](https://www.cmegroup.com/education/courses/technical-analysis/support-and-resistance), and [CME's trade-plan guidance](https://www.cmegroup.com/education/courses/building-a-trade-plan/trading-strategies-in-your-trade-plan). They are starting points for users to adapt, not claims of a tested edge.

`src/domain/stats.ts` exports `calculateStrategyStats`; SQLite reads and typed `strategies:list/get/create/update/delete/clone` handlers stay in Electron main. Performance includes **closed, visible archived trades only**: win rate is profitable trades divided by all closed trades, including breakevens; average R is mean net P&L / original money risk for trades with known risk. Profit factor is gross positive net P&L / absolute negative net P&L, reported **separately by currency**. No-loss and no-movement cases have explicit states. Best session is the highest win rate among sessions; ties use the larger sample and then the fixed session order. Its sample size is shown. Step 6 supplies an automatically detected session when a historical explicit label is absent.

Future Trade Entry should store positive integer `trades.initial_risk_minor` in the account currency at entry. Existing/imported trades retain NULL for unknown risk; statistics do not reconstruct original risk from current instrument specs. A stored `trades.session` (`asia`, `london`, `newYork`, `overlap`, or `other`) takes precedence over automatic detection. Empty statistics remain unavailable until closed trades are assigned. Template seeds run once, and optimistic revision checks prevent stale edits from overwriting newer versions. Desktop smoke tests cover native drag/drop, keyboard reordering, localized cloning, populated statistics, and preserved trade history after deletion, using temporary data only.

## Step 5: Daily Plan and mandatory trade planning

Daily Plan is saved **per account and local calendar date**. It contains instrument biases/key levels, maximum trades, maximum realized daily loss (account currency), intended strategies, news to avoid, and notes. News items support optional links to the local economic events added in Step 7; no live news feed is implemented. The discipline panel shows the selected day's trade reservations/executions and realized P&L, plus the containing Monday–Sunday week's unplanned count and compliance rate. Compliance means an executed trade was planned and has no recorded compliance flags; unexecuted plans are excluded from its denominator.

Create today's Daily Plan before opening the four-step **New Trade Plan** wizard:

1. Select an account, instrument, direction, and strategy; check every required entry rule.
2. Describe the setup and attach a screenshot. The main process opens a native file picker for PNG/JPEG/WebP (10 MiB maximum), decodes it, and stores a PNG under `%APPDATA%/TraderApp/trade-screenshots/`. SQLite stores an opaque filename; the renderer cannot choose a filesystem path. Keep this directory with database backups. Unused uploads are retained locally.
3. Enter planned entry, SL, TP, risk percentage, and an explicit currency conversion rate when needed. The existing exact lot calculator floors volume to the instrument step. Instrument specifications must be complete. The displayed lot size is what the trader must enter in MT5 themselves.
4. Review validation and save. Electron main recomputes the calculation and checks the current account balance, required checklist, setup, screenshot, minimum R:R, maximum risk, and today's limits in the same transaction as saving. A missing Daily Plan or reached limit blocks saving. Planned reservations plus executed trades count toward the daily trade cap; cancelled/expired plans do not. Daily loss uses **net realized P&L**, including partial MT5 exits, and excludes deposits and floating P&L.

Settings contains minimum R:R, maximum risk %, validity minutes, entry tolerance in instrument pips/points, and lot-deviation tolerance %. Defaults are 2R, 1%, 60 minutes, 3 pips/points, and 5%. Settings are local workflow limits chosen by the user. Each saved plan freezes the original checklist text/required flags, calculation, money risk, price/lot targets, specification and conversion values, and matching tolerances. Later strategy/specification edits cannot rewrite that evidence.

## How the plan → MT5 trade linking works

The app remains read-only toward MT5: saving a plan does not open a trade, and no bridge command places, modifies, or closes orders. Open the trade yourself in MT5, then use Accounts → Sync now (or the existing automatic sync interval).

After each successful snapshot, `src/domain/tradeMatcher.ts` compares new executions with unused plans by account, normalized instrument, direction, execution timestamp, and entry distance. Known suffixes such as `XAUUSDm`/`XAUUSD.` and explicit aliases such as `GOLD` are normalized conservatively. **BTCUSD and BTCUSDT stay different.** Entry tolerance is snapshotted as an absolute price distance. A later sync can match an expired plan when the actual execution was inside its original validity window; a trade opened before plan creation can never acquire pre-trade status retroactively.

A unique match merges execution and plan into **one trade row**, preserving the plan's strategy, setup, screenshot, and original rule checks. Its status becomes `open`, then `closed` when broker exit history arrives. Broker ticket, entry, remaining lots, SL/TP, floating P&L, and closing data come from sync. Position identifiers, execution time, and direction distinguish netting reversals: MetaTrader may retain the same position identifier through a reversal ([position properties](https://www.mql5.com/en/docs/constants/tradingconstants/positionproperties)). Closing deals have independent identities ([deal properties](https://www.mql5.com/en/docs/constants/tradingconstants/dealproperties)); `broker_realizations` deduplicates their P&L while preserving one position-cycle row. Repeated sync does not add its profit twice.

Observed lot deviations, oversizing, moved/removed SL, changed TP, and excessive entry slippage remain visible as warning flags. Unknown historical stop fields are not treated as removed stops. Only observations available during sync can be checked; changes made and restored between observations cannot always be reconstructed. Warning flags suggest mistake tags during review; assigning a tag never clears the evidence.

No match creates an unplanned trade with `UNPLANNED_TRADE`. Multiple eligible plans leave the execution unplanned with candidate IDs for manual selection. Daily Plan provides Unplanned and Needs review lists, manual link/unlink actions, and plan-versus-actual details. A manual link may accept an entry beyond tolerance and records slippage, but still requires the same account/instrument/direction and a genuinely earlier, valid plan. Unlink preserves the execution and money ledger, restores the old plan as cancelled, and suppresses automatic relinking. Cancelled plans never match again. Expiration is evaluated when planning data is accessed and when matching on sync.

Review an imported/unplanned execution by assigning a strategy and the rules actually followed, setup/screenshot, mistake tags, emotion rating (1–5) and text, and notes. These checklist records use `post_hoc=true` and never make the execution planned. Frozen pre-trade checks remain separate. MT5-linked closing values cannot be edited through the manual close API. For manual accounts, start a saved plan locally, then close it with exit price and the editable P&L estimate using frozen pip values; include fees/swap in the final net P&L. This updates the recorded balance without requiring Python or MT5.

Migration 006 preserves existing trades/attachments while extending the lifecycle to `planned`, `open`, `closed`, `expired`, and `cancelled`. It adds plan/compliance/review snapshots, daily structured data, rule provenance, and the realization ledger. The table rebuild temporarily disables foreign-key enforcement outside the transaction, verifies all foreign keys before commit, and restores enforcement afterward. Planning IPC is restricted to the trusted main frame, validates payloads, and rejects stale trade revisions. Pure `validateTradePlan`, `matchTradeToPlans`, and `evaluateTradeCompliance` are reusable by future modules. Unit/integration tests use mocked MT5 snapshots; no broker login or trading action is needed.

## Step 6: Trade Archive and mistakes analytics

Archive lists closed trades with execution prices, lots, net P&L, R, session, screenshots, notes and mistake tags. Filter by account, instrument, strategy (including unassigned), session, win/loss/breakeven, mistake, and inclusive closing-date range. Sort and paginate independently. The performance cards, analytics and CSV export always use **all filtered trades**, not only the visible page. CSV export uses a native save dialog, UTF-8 with BOM, escaped multiline fields and spreadsheet-formula protection; it is limited to 20 MiB.

Open a trade to see its original plan versus execution, frozen rule checklist and pre-trade/post-hoc provenance, screenshot, compliance warnings and review. Reviews and multiple mistake tags can be changed for any execution. Financial fields can be corrected only for manual trades without broker identities or realizations; broker/import execution data remains read-only. Manual P&L corrections update the account balance. Planned initial risk and original plan evidence remain immutable. Revisions prevent stale edits from overwriting a newer sync or review.

Deleting a trade from Archive requires confirmation and **hides it from Archive and performance reports**. Its money ledger, original execution and discipline evidence remain intact, so the recorded account balance does not change. Repeated broker sync cannot resurrect it. This operation never deletes or changes a broker order. Migration 007 adds the visibility and mistake-retirement fields without rewriting old migrations.

Settings contains the customizable mistake list with Russian and Kazakh names. Add or rename a mistake, or confirm its removal from new selections. Removed definitions are retained for existing tags, historical filters and analytics; removing a tag from a trade is a separate action. The six seeded definitions can be customized the same way.

Session settings define Asia, London and New York windows in minutes and a fixed UTC offset. Windows include their start and exclude their end; overnight windows work, multiple active windows produce `overlap`, and no active window produces `other`. Default hours are illustrative classification settings, not a market schedule. Adjust them and the offset for your own trading sessions and daylight-saving changes. Automatic session labels use **opening time** and update when settings change; previously recorded explicit labels take precedence. Date filters and weekly/monthly trend buckets use the same configured offset and closing time. Weeks start on Monday.

The analytics tab charts mistake frequency, absolute losses attached to each mistake, weekly/monthly trends, and win rate with versus without mistakes (breakevens remain in the denominator). A trade carrying several mistakes contributes its full negative net P&L to each tag; these per-tag amounts are associations, not additive or causal loss attribution. Trend loss totals count each tagged losing trade once. Monetary summaries and charts stay separate by account currency; no implicit FX conversion occurs.

Overall performance shows total net P&L, win rate, profit factor, average R with its known-risk sample size, and maximum drawdown. Drawdown is the largest peak-to-trough fall of cumulative **closed-trade net P&L**, ordered by closing time and ID, starting at zero; it excludes cash deposits/withdrawals and floating equity. Profit factor distinguishes no losses from no movement. Unknown initial risk yields no R value. Empty datasets show unavailable metrics rather than invented zeros for ratios.

Pure reusable functions live in `src/domain/mistakeStats.ts`, `archivePerformance.ts`, and `tradeSessions.ts`; typed contracts are in `shared/archive.ts`. SQLite queries, CSV generation and archive/mistake/session IPC stay in Electron main. Tests cover mixed currencies, duplicate tags, period boundaries, overnight sessions, drawdown, zero/unknown metrics, filtering, revisions and historical preservation. The desktop smoke suite exercises the Archive against isolated fixtures without Python, MT5 or real credentials.

## Step 7: Journal and Calendar

Journal stores dated reflections with mood (1–5), market notes, what went well/wrong, lessons, tags and image attachments. Multiple entries can share a date. New entries are global to your workspace; choosing a Calendar account does not hide journal reflections or news. Search is literal and case-insensitive across reflection text, legacy titles and tags, with inclusive date-range and exact-tag filters, pagination, editing and confirmed deletion. Migration 008 preserves existing journal content and account/trade associations while adding the structured fields.

Attach up to ten images through a native picker (PNG/JPEG/WebP, 10 MiB each). Main decodes and stores normalized PNG files under `%APPDATA%/TraderApp/journal-attachments/`; the renderer receives opaque IDs and previews. Include this folder with database backups. Removing an attachment or deleting an entry removes its database reference; image files remain locally for recovery. No renderer filesystem paths are accepted.

Calendar shows a Monday-first month grid with **visible closed-trade net P&L by closing date**, trade counts, journal indicators, daily plans and economic events. Account filters apply to trades and plans. Monetary totals, winning/losing/breakeven days and best/worst day remain separate by currency; empty days are excluded from those comparisons, and tied best/worst values use the earliest date. Open positions, partial realizations of still-open trades, deposits and withdrawals are excluded, matching Archive's closed-trade reporting rather than the account cash ledger.

Trade and event times use the fixed UTC offset configured in Settings → Sessions. Journal dates and daily-plan dates stay on their authored calendar dates. Click a day to inspect its trades, plans, journal entries and news; links open the selected record in its module. Calendar does not change trading or planning limits.

Economic events support manual creation, revision-safe editing, confirmed deletion and CSV import. Enter date/time, currency, impact (`low`, `medium`, `high`) and title. Times are interpreted in the displayed fixed UTC offset and saved as UTC instants; daylight-saving shifts are not inferred. Events are local notes, with no live news provider in this step.

Import a **UTF-8 CSV** (optional BOM), up to 1 MiB and 1,000 data rows. Use these exact column names in any order:

```csv
date,time,currency,impact,title
2026-10-15,15:30,USD,high,"Example release, verify the time"
2026-10-16,09:00,EUR,medium,Example survey
```

These rows illustrate the format, not a real economic schedule. Dates use `YYYY-MM-DD`; times use 24-hour `HH:mm`. Commas and line breaks inside titles must be quoted; embedded quotes are doubled. The import dialog shows the timezone, preview and duplicate count before confirmation. Invalid files are rejected in full. Identical UTC instant/currency/impact/title combinations are skipped, including case/whitespace-equivalent titles. Confirmation tokens expire after ten minutes and cannot be reused.

Daily Plan's **News to avoid** retains free text and adds checkboxes for events on its date. Linked items open their Calendar event, including after rescheduling; their authored warning text is preserved. Deleting a news event detaches its saved plan links while keeping that text. Older placeholder event IDs are detached during migration. Unknown new links are rejected at save time.

Daily aggregation is reusable through `aggregateCalendarMonth` in `src/domain/calendar.ts`; CSV normalization/parsing lives in `src/domain/newsCsv.ts`. Typed contracts are in `shared/journalCalendar.ts`, with database access confined to Electron main. Tests cover currency separation, UTC/month boundaries, leap years, empty days, duplicate inputs, journal search/attachments, migrations, linked-event cleanup, import atomicity and IPC confirmation boundaries.

## Step 8: Trading Charts

Chart supports one, two or four independent candlestick panes with instrument/provider selection and M1, M5, M15, H1, H4 and D1 timeframes. Binance supplies public **spot** prices; these are not XM/MT5 quotes. No Binance account or API key is needed. Network traffic stays in Electron main, with candles and connection status delivered through typed IPC. Existing manual-account features work without a market-data connection.

`electron/market-data/provider.ts` defines `MarketDataProvider`: `getHistoricalCandles(symbol, timeframe, from, to)`, `subscribeCandles(symbol, timeframe, callback)` and `listSymbols()`. Times are UTC Unix seconds; history ranges include `from` and exclude `to`. History requests are bounded to 5,000 bars and paginated in batches of up to 1,000. Candle streams return an unsubscribe function; leaving Chart, changing selections, reloading or closing the app releases the connections. Transport timeouts, bounded reconnect backoff and explicit retry states keep unavailable data from crashing the app; a restored stream refreshes its recent history.

`BinanceProvider` uses the official [market-data-only endpoints](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md): `https://data-api.binance.vision/api/v3/exchangeInfo`, `/api/v3/klines`, and `wss://data-stream.binance.vision:443/ws/<symbol>@kline_<interval>`. See the [REST kline reference](https://github.com/binance/binance-spot-api-docs/blob/master/rest-api.md#klinecandlestick-data) and [WebSocket stream reference](https://github.com/binance/binance-spot-api-docs/blob/master/web-socket-streams.md). Availability depends on internet access and the provider's regional restrictions.

The **Forex (Twelve Data-style)** provider is deliberately a stub. Without a key, it shows “API key required”; after a key is saved in Settings, it still clearly says the provider is not implemented. It makes no Forex requests and does not display fabricated candles. Keys are encrypted locally with Electron `safeStorage`, never returned to the renderer, and can be removed in Settings. Completing this provider requires a separately verified data-service integration.

Drawing tools include horizontal lines, trend lines, rectangles, text labels and Fibonacci retracements. Use one anchor for a line/label and two anchors for a trend/zone/Fibonacci drawing. Select a drawing to move or delete it. UTC time/price anchors are saved per **provider and instrument**, shared across panes and timeframes. Migration 009 preserves earlier account/trade drawing records while enabling these instrument-scoped drawings. Concurrent edits use revision checks. Pure validation, translation and Fibonacci geometry live in `src/domain/chartDrawings.ts`.

Session bands and countdowns reuse Settings → Sessions (Asia, London, New York, enabled windows and fixed UTC offset). Overlapping and overnight sessions are supported; starts are inclusive and ends exclusive. These are visual time windows, including weekends, rather than an exchange holiday calendar. `src/domain/sessions.ts` contains reusable, tested interval and countdown calculations. Adjust the offset manually when daylight-saving rules change.

Open trades display entry, SL and TP reference lines from the local trade records, including the latest MT5 sync. These lines never send or change broker orders. Symbol suffix normalization is conservative; BTCUSD and BTCUSDT remain distinct. Price-feed differences can make a broker level differ from the Binance spot price.

Vitest covers sessions, provider responses/reconnects, drawing persistence, encrypted-key settings and IPC validation. The chart desktop smoke uses deterministic REST/WebSocket fixtures in a temporary app-data folder to check drawing tools, layouts, live updates, reconnects, Forex fallback, translations and restart persistence without an external account.

Charts use [TradingView Lightweight Charts™](https://www.tradingview.com/), Copyright (с) 2025 TradingView, Inc., licensed under Apache-2.0. The library's attribution logo and copyright notice are displayed on the Chart page.

## Step 9: Strategy analyzers and backtesting

This step adds pure TypeScript under `src/domain/`, with no new screen, database writes, network calls or trading actions. `strategyAnalyzer.ts` defines `StrategyAnalyzer.analyze(candles, options)`, returning fresh `signals`, typed level/zone/marker `overlays`, a 0–100 heuristic `score`, and `bullish`/`bearish`/`neutral` direction. `analyzerRegistry.ts` exports an independent registry factory and a shared registry with `snr`, `smc`, and `ict`.

Supply **completed standard OHLC candles only**, in strictly increasing UTC Unix seconds, using the existing `shared/charts.ts` candle type. Candle times identify their **opening** timestamps; signals become available only at that candle's close. The caller must exclude a still-forming live candle before analysis or replay. Gaps remain gaps; malformed, duplicated or reversed bars are rejected. Analysis accepts at most 10,000 candles and backtests at most 5,000. Start with windows of 1,000 bars or fewer: full-prefix replay is synchronous and can take tens of seconds near the cap, or longer with many persistent zones/levels. A future UI must run this work off its render thread and support job cancellation. Price/volume data must be finite, prices positive, and OHLC wick geometry valid.

### Deterministic pattern rules

These are explicit, testable interpretations of SNR/SMC/ICT, not a claim that discretionary trading concepts have one canonical algorithm:

- **Swings:** a high/low must be strictly above/below every neighbor across `swingLeft` and `swingRight` (both default 2). Equal plateaus do not qualify. A pivot is known only when its right-side confirmation candle closes. Markers retain the pivot anchor and separate `detectedIndex`/`detectedAt` confirmation metadata.
- **SNR:** same-side confirmed pivots cluster around a fixed first-pivot price within `levelTolerance`; `minTouches` defaults to 2. Levels become eligible on the candle after their touch requirement is confirmed. Breakouts require a fresh close crossing beyond the level plus `breakoutBuffer`. A subsequent wick touch and close holding the broken side emits one retest. A close back through the level cancels that breakout cycle. Stops use the breakout/retest candle extreme or the outside of the level tolerance, whichever is farther, plus `stopBuffer`.
- **SMC/ICT structure:** confirmed swings are labeled H/L, HH/HL/LH/LL or equal highs/lows. The first close beyond an unbroken confirmed swing emits BOS; a break opposite the existing structure direction emits CHoCH. Stops use the opposite confirmed swing, falling back to the signal candle extreme when needed.
- **Order blocks and FVGs:** a structure break marks the full wick range of the last opposite-body candle in `orderBlockLookback` (default 20). A later close beyond its far boundary invalidates it. A strict three-candle wick gap wider than `minGap` marks an FVG; a later wick fully reaching the far edge fills it. Partial fills stay active. These zones provide context and do not independently trigger entries.
- **Liquidity:** at least `max(2, minTouches)` confirmed same-side swings within tolerance establish an equal-high/low pool. A later wick beyond the pool and close back across it emits a sweep signal, with a stop beyond the sweep candle. Swept or close-broken pools are retired. Close breaks and liquidity sweeps are the SMC/ICT entry triggers.
- **Range and killzones:** the most recent `rangeLookback` candles (default 100) define the low/high range, 50% equilibrium, discount and premium halves. Session zones reuse the enabled Asia/London/New York hours and fixed UTC offset from `SessionSettings`, including overnight and overlapping windows. Pass saved settings explicitly; the default uses the shared session defaults. Signal membership uses the candle's opening timestamp. ICT requires an active session by default; SMC/SNR do not. `requireKillzone` overrides that choice. Bands and ranges are current snapshots, not historical claims that the full range was already known.

All distance options (`levelTolerance`, `breakoutBuffer`, `stopBuffer`, `minGap`) use absolute quote-price units and default to zero. RR defaults to 2; generated targets are reference entry ± initial price risk × RR. Stops or targets that cannot form valid positive-price geometry produce no signal. Scores express configured pattern confluence, not success probabilities. Signals contain only setups first detected on the final supplied bar; overlays retain earlier confirmed patterns. Active zones, touch counts and current ranges evolve as new bars arrive, while historical detection markers remain stable.

### Run a backtest

```ts
import { createAnalyzerRegistry } from './src/domain/analyzerRegistry.js';
import { runBacktest } from './src/domain/backtester.js';
// closedCandles: Candle[] from an already-loaded, completed historical series
const registry = createAnalyzerRegistry();
const result = runBacktest(registry.get('smc'), closedCandles, {
  analyzerOptions: { swingLeft: 2, swingRight: 2, levelTolerance: 0.5 },
  rr: 2,                  // overrides analyzerOptions.rr
  costR: 0.05,           // fixed round-trip cost in initial-risk units
  intrabarPolicy: 'stopFirst',
  closeAtEnd: false,
});
console.log(result.stats, result.equityCurve);
```

`runBacktest` passes the analyzer only a fresh, frozen prefix ending at the current closed candle, with copied/frozen options. Signals cannot refer to an earlier bar or use a different reference entry from its close. A setup enters at the **next supplied candle's open**, retaining its SL and recalculating TP from actual fill-to-SL distance and configured RR. A gap that puts SL on the wrong side skips entry. Only one position is held at a time: opposing simultaneous setups are skipped; same-direction setups use highest score then stable ID. Previously seen signal IDs cannot re-enter. Skip reasons are returned for inspection.

Open positions are evaluated against each later bar, including their entry bar. Adverse gaps through SL fill at the opening price; favorable gaps through TP fill at TP without assumed price improvement. If both SL and TP are touched within a bar, the trade is marked `ambiguous` and uses `stopFirst` by default; `targetFirst` is available for sensitivity checks. OHLC alone cannot determine intrabar ordering. These rules are explicit simulation assumptions; see the [TradingView broker-emulator discussion](https://www.tradingview.com/pine-script-docs/concepts/strategies/#broker-emulator) for why execution timing and intrabar assumptions matter.

`trades` contains closed simulations; `openPosition` keeps unfinished exposure separate and `pendingSignals` contains the final selected setup with no next open to fill it. With `closeAtEnd: true`, remaining exposure closes at the final candle's close with exit reason `endOfData`. Entry/exit timestamps identify bars, not exact intrabar execution instants. The cost model deducts `costR` once per closed trade; it does not model spread, order-book liquidity, latency or variable commissions.

`stats` reports closed sample size (`tradeCount`), wins/losses/breakevens, percent win rate (including breakevens in the denominator), average net R, total net R, profit factor, maximum realized drawdown in R and ambiguous-trade count. Profit factor is positive net R divided by absolute negative net R; `profitFactorState` distinguishes finite results, no losses and no movement. Empty ratios are `null`. The equity curve starts at zero R and adds one point per close; drawdown includes that initial peak and excludes floating exposure. Confidence is only a sample-size label: **low <30, medium 30–100, high >100**; it does not establish statistical significance or future profitability.

### Add a new analyzer

1. Add a pure module in `src/domain/analyzers/` exporting a `StrategyAnalyzer` with a unique lowercase ID. Use only supplied candles/options and no mutable cross-call state, wall clock, network, React or Electron imports.
2. Validate candles/options, detect events using the available prefix, and emit only fresh setups on the final bar. Use `makeSignal` for valid close-reference entry/SL/TP geometry and stable event IDs; return `emptyAnalysis(candles)` when there is no setup. Include detection metadata on any overlays. If a plugin needs new options, extend the typed `AnalyzerOptions` contract and its runtime resolver together.
3. Register it on an `AnalyzerRegistry` instance, or add it to `createAnalyzerRegistry()` to make it built-in. Both `registry.analyze(id, ...)` and `registry.get(id).analyze(...)` validate and copy outputs and freeze copied inputs. This enforces the data contract; arbitrary plugin code is not a security sandbox.
4. Add hand-crafted bullish/bearish, boundary, invalid-input and empty-data Vitest fixtures. Replay every prefix to prove delayed confirmation; assert that adding future candles cannot change earlier events or completed backtest trades. Run `npm test` and `npm run build`.

Minimal registration pattern (the empty detector is intentionally left for the new implementation):

```ts
import type { StrategyAnalyzer } from './src/domain/strategyAnalyzer.js';
import { AnalyzerRegistry } from './src/domain/analyzerRegistry.js';
import { emptyAnalysis, resolveAnalyzerOptions, validateCandles } from './src/domain/analysisPrimitives.js';

const customAnalyzer: StrategyAnalyzer = {
  id: 'my-pattern', name: 'My pattern',
  analyze(candles, options) {
    validateCandles(candles);
    resolveAnalyzerOptions(options);
    return emptyAnalysis(candles); // Replace with causal detection and signal creation.
  },
};
const customRegistry = new AnalyzerRegistry().register(customAnalyzer);
customRegistry.analyze('my-pattern', []);
```

Vitest covers handcrafted SNR/SMC/ICT patterns, both directions, pivot delays, gaps, session boundaries, invalidated zones, immutable registry boundaries, all-prefix replay, no-look-ahead execution, ambiguous exits, costs, unfinished positions, numeric edge cases, drawdown and confidence thresholds. No real market connection or MT5 installation is required.

## Step 10: Market Analysis Assistant

Open **Analysis** for a strategy-first, chart-free desk. The compact Market context section retains the provider, market and timeframe needed for meaningful statistics; there is no instrument-management table on this page. The page analyzes the latest **500 completed candles** and reruns after each provider-confirmed close or corrected historical response. Forming ticks do not change the closed-candle assessment. Initial/reconnected REST history is classified at its request time using the selected timeframe; streaming completion uses Binance's explicit `k.x` flag. Keep the computer clock accurate. Provider failures and missing API keys have visible retry/setup states; data from a different instrument or timeframe is never retained as its current result.

Each saved strategy, including templates, has a persistent analyzer association. Migration 010 maps SMC/ICT/SNR templates automatically; future clones inherit their association. Previously authored custom strategies and older clones require an explicit choice in the card's analyzer selector. Checklist wording, names and manually checked rules are not interpreted as executable code. The selector runs the chosen deterministic algorithm while preserving the user's checklist and past trade evidence. Changing a checklist does not silently change the algorithm. Each card lists nearby active support/resistance levels, order blocks, imbalances/FVGs and premium/discount ranges with their exact price bounds, current closed price position and confirmation time. Structure events such as BOS/CHoCH appear as explanations below the estimate; they are not drawn on a chart. The separate Chart page retains its drawing tools.

Backtests run in a dedicated Web Worker with no Electron/Node API, database or broker access. The UI remains responsive and offers cancellation/retry; changing selection or configuration terminates stale work and ignores late messages. A 24-model LRU cache survives page navigation for the current renderer session. Its keys include all closed OHLCV values, provider, symbol, timeframe, analyzer/options, sessions, execution assumptions and an engine version. Historical corrections invalidate results. Identical algorithms assigned to multiple cloned strategies share computation, but retain separate cards. Cache entries are not persisted to disk.

### Reading estimates and comparisons

Each displayed probability or historical win-rate percentage has its **sample size and low/medium/high evidence label next to it**, including the comparison table. For a current setup, historical samples include only executed, closed trades with the same analyzer/options, provider, symbol, timeframe, **signal kind and direction**. Open trades, pending signals and unrelated setup types are excluded. With no fresh setup, historical win rate is explicitly labeled as all algorithm setups; directional estimates stay unavailable. Conflicting fresh buy/sell signals or zero completed matching trades also suppress estimates.

The displayed up/down values are conditional **upper/lower barrier estimates for the selected setup**, not probabilities of the next candle's direction. Let `s` be its confluence score (0–100), `w` the matching historical target wins, and `n` the matching closed sample count. The explicit heuristic uses two prior pseudo-observations:

```text
prior toward the signal target = 0.5 + 0.5 × s / 100
p(target first) = (w + 2 × prior) / (n + 2)
buy:  up = 100 × p; down = 100 − up
sell: down = 100 × p; up = 100 − down
```

This is a smoothed, confluence-weighted estimate. The score-to-prior mapping has **not been calibrated or validated out of sample**. The assistant uses default analyzer RR, zero modeled costs, conservative stop-first ambiguous bars and no forced end-of-data exits. Favorable target outcomes therefore correspond to wins for these particular simulations; real costs and execution differ. The page shows the methodology and a visible disclaimer: statistical estimates are not guarantees or financial advice.

Confidence remains a sample-size label (`<30` low, `30–100` medium, `>100` high), not a measured probability of correctness. A best-strategy highlight requires a current unambiguous setup, at least **30 matching closed trades**, and positive average R. Eligible candidates are ranked by average R, then profit factor, then win rate; statistical ties produce no highlight. Multiple copies of the same model cannot acquire an artificial advantage from their names or display order.

## Adding a market-data provider

1. Implement `MarketDataProvider` in `electron/market-data/`: `listSymbols()`, `getHistoricalCandles(symbol, timeframe, from, to)` and `subscribeCandles(symbol, timeframe, callback)`. Keep REST/WebSocket traffic in main. History uses UTC opening timestamps in seconds with `from` inclusive and `to` exclusive, strictly ordered standard OHLCV bars, and bounded pagination.
2. Emit `{ type: 'candle', candle, closed: boolean }`; mark `closed` only when the provider confirms completion. Emit connection/status errors using the existing typed contracts and return an unsubscribe function that stops sockets, timers and reconnects. Validate provider payloads, cap response sizes and implement timeouts/backoff. A reconnect must let consumers backfill missing historical bars.
3. Add its ID to `MarketProviderId` and the exact runtime allowlists, then register the instance in `electron/ipc/charts.ts`. Add a numbered migration if a persisted drawing-provider constraint must change. Extend the provider selectors and RU/KK labels in Chart and Analysis. Never accept arbitrary renderer URLs, filesystem paths or executable code.
4. For credentials, follow the existing encrypted `safeStorage` pattern: store/use keys in main and expose only configured/unconfigured status. Missing keys must return an actionable typed error without making manual features unavailable. Verify the provider's real endpoints, symbol mappings and rate limits before implementation; the current Forex stub intentionally makes no request.
5. Add mocked REST/WebSocket tests for parsing, timeframe/range semantics, forming/closed candles, out-of-order data, reconnects, rate limits, errors and unsubscribe cleanup. Extend the desktop fixture to test both Chart and Analysis. Run tests, lint, build and smoke checks.

## Known limitations and remaining TODOs

- **Forex/XM pricing:** Binance is public spot data, not broker quotes. The Forex provider remains the requested stub; a verified licensed provider integration is needed for live FX/gold/index analysis. BTCUSD and BTCUSDT are distinct instruments. Missing broker-specific instrument specifications still require verification in MT5.
- **Model evidence:** the included SNR/SMC/ICT interpretations and confluence prior are explicit heuristics. Add out-of-sample/walk-forward calibration, costs/slippage appropriate to the instrument and data-quality checks before treating estimates as validated forecasts. The current 500-bar window can yield a small sample, and many bars correctly have no fresh setup. Text checklists need an explicit coded analyzer for rule-specific automation.
- **Research scale:** the assistant uses one background job and a bounded memory cache; pure prefix replay is intentionally limited. Larger datasets need incremental computation and a richer persistent cache. The current simulator models one position at a time, uses OHLC barrier assumptions and reports realized R drawdown rather than marked-to-market cash equity.
- **Sessions and news:** session timezones use fixed UTC offsets; daylight-saving changes require manual adjustment. Economic news is manually entered/imported, with no live calendar subscription.
- **Distribution:** the installer and placeholder icon are development artifacts. Replace branding, obtain a signing certificate and define a release/update process before wider distribution. Auto-update and macOS/Linux installers are not configured.
- **Development dependency audit:** the packaging toolchain currently inherits a moderate `sprintf-js` advisory through electron-builder's download/proxy dependency. Production dependencies audit clean at this implementation pass. Track an upstream patched packaging release; no forced downgrade or unrelated dependency changes were applied.

The app remains read-only toward the broker. Analysis and backtesting do not place, modify or close orders, and none of the estimates bypass pre-trade discipline checks.

### Existing MetaApi Cloud connection (advanced Account ID mode)

Choose **Accounts → Brokers / Prop → Add account**, then the advanced existing MetaApi Account ID connection mode. The default server/login/password workflow is described below. First register at https://app.metaapi.cloud and add your XM **MT5** account using its exact server, trading login and **investor (read-only) password**. Use cloud-g2, deploy the account and wait for Connected. MetaApi is a separate service with its own fees; this app does not deploy or purchase cloud resources.

Copy the MetaApi Account ID, API token and region from its API Access page into TraderApp, along with the matching trading login/server. Account ID is not the numeric trading login. Test connection, verify the displayed identity/balance, then confirm. Tokens are encrypted using Electron safeStorage, never logged or returned by read IPC. This advanced Account ID mode uses main-process HTTPS GET requests to the region-specific MetaApi host; redirects are disabled. Investor mode must be positively confirmed. The separate server/login/password mode can create a cloud connection after explicit consent; no mode implements orders.

Sync now and the existing optional interval refresh broker balance/equity, positions and paginated deal history. Cloud MT5 data retains source `mt5` and original tickets so plan linking, review and deduplication remain consistent across local/cloud transport. The account broker label identifies MetaApi Cloud. You can reconnect the same account via either transport without duplicating its history. Disconnect removes the local token and stops local auto-sync; stop/delete the cloud deployment separately in MetaApi to stop any service charges.

Limitations: requires an active MetaApi account, token, internet, supported XM server and cloud-g2 investor-mode reporting. MT4 cloud accounts are not supported by this adapter. History is limited to what MetaApi exposes (250,000 deals maximum), fetched fully on each sync; use a reasonable interval for large accounts. Invalid/incomplete responses fail before database changes; no partial snapshot is committed. Live XM access must be verified with your own account; automated tests use synthetic cloud responses only.

Reference: https://metaapi.cloud/docs/client/restApi/api/readTradingTerminalState/readAccountInformation/ and https://metaapi.cloud/docs/client/restApi/api/retrieveHistoricalData/readDealsByTimeRange/.

Validation for MetaApi addition (0.2.1): all 1,431 unit tests pass; production TypeScript/Vite build and lint pass. `node scripts/metaapi-smoke.mjs` verifies the full cloud connection form through typed IPC with synthetic GET responses, no Python, Windows safeStorage and RU/KK. `node scripts/broker-smoke.mjs` verifies the existing local bridge error/import/restart flows remain intact. These tests do not authenticate to a live XM account.


## 0.3.0: portfolio panels and strategy desk

The sidebar automatically folds to an icon rail, expands on hover/focus without shifting the workspace, and supports Escape and a persistent pin. Night and Day use a blue/violet accent. Accounts now opens a read-only portfolio hub with XM, Binance and Bybit panels; **Manual journal** retains all existing local account, cash-flow and review functions without deleting data. XM shows the broker-reported balance/equity (not a reconstructed ledger sum), positions, last synchronization and paginated closed history. Broker passwords and external execution controls are not added.

### Binance and Bybit setup

Create a system-generated HMAC API key in the exchange website, restricted to reading. In Accounts choose Binance or Bybit, Add account, enter API key/secret, select region where applicable, history pairs and 1–90 day import window, test, then confirm. Password login, RSA keys, testnet and OAuth are not implemented. Secrets stay in Electron main and safeStorage-encrypted SQLite; the renderer never receives saved secrets. Every network call is an allowlisted HTTPS GET with redirects disabled. No orders, withdrawals, transfers or remote account management are implemented.

- **Binance Global Spot:** balances for all returned Spot assets; executions for up to ten explicit symbols. Reading must be enabled, with trading, transfers and withdrawals disabled. Futures and other wallets are outside this connector's scope. History is requested in daily windows and split when saturated.
- **Bybit Unified:** Global or Kazakhstan account domain, with positively confirmed Read-Only key. Spot, linear and inverse executions; Funding wallets are not included. History uses cursor pagination and seven-day windows. Wallet balances, equity, USD valuations and borrowed amounts remain distinct; unavailable free balances display a dash.
- Raw amounts remain decimal strings, preserving tiny crypto quantities. Currencies are not added together. Fills represent order executions, not closed round-trip P&L, and are stored separately from the discipline ledger so they cannot fabricate a win rate or reduce daily-loss totals.
- Snapshots show their last refresh time. Sync now refreshes balances and imports the rolling window; older local fills remain, deduplicated by connection/category/symbol/ticket. Imports are bounded to 120 history requests and explicitly warn if truncated. Retention and window restrictions imposed by the exchange can limit older history.
- Reconnect permits key rotation only for the same exchange account identity. Disconnect erases saved keys and retains the last snapshot/history. Delete removes the local copy, never the remote exchange account. API authentication, clock, region, permissions, rate limits and incomplete data errors are localized.

Official endpoint references: [Binance Spot account/trades](https://developers.binance.com/en/docs/catalog/core-trading-spot-trading/api/rest-api/account), [Binance key restrictions](https://developers.binance.com/en/docs/catalog/core-trading-wallet/api/rest-api/account), [Bybit authentication and regional hosts](https://bybit-exchange.github.io/docs/v5/guide), [key permissions](https://bybit-exchange.github.io/docs/v5/user/apikey-info), [wallet](https://bybit-exchange.github.io/docs/v5/account/wallet-balance), [executions](https://bybit-exchange.github.io/docs/v5/order/execution).

Strategies can still be created, edited and cloned with user checklists. Analysis explicitly binds a saved strategy to SNR/SMC/ICT; freeform checklist text is not executable. Directional percentages are the existing uncalibrated, same-setup historical barrier estimates, accompanied by sample size and confidence. No-data and no-sample states stay unavailable rather than displaying invented probabilities. This workspace supports planning and review; it cannot promise profit or prevent losses at a broker.

New files: shared/exchanges.ts, electron/exchange-client.ts, exchange-service.ts, ipc/exchanges.ts, migrations/011_exchanges.ts; src/features/accounts/AccountHub.tsx and ExchangePanel.tsx; src/domain/analysisContext.ts. Existing accounts and SQLite data are migrated in place.

Validation for 0.3.0 (2026-10-15): **1,497 unit tests in 63 files pass**. Production TypeScript/Vite build and ESLint with zero warnings pass. All twelve desktop smoke suites pass, including mocked MetaApi, Binance/Bybit balances/history, encrypted credentials, deduplication, pagination, restart persistence and read-only requests. Separate shell/theme checks pass in RU/KK. No live exchange or XM credentials were used. The NSIS x64 installer was produced successfully at `release/TraderApp-0.3.0-x64-Setup.exe` (120,085,280 bytes, unsigned). **Packaged startup verification is blocked on this machine:** Windows Device Guard rejects the generated executable before it starts. `npm run test:packaged` therefore did not pass for this release; code signing or deployment approval from the device administrator remains necessary for that environment. Security policy was not changed.


## 0.4.0: server/login/password and broker portfolio

The default **Accounts → Brokers / Prop → Add account** dialog now accepts a broker or prop-company label, account name, exact MT5 server, trading login and **investor (read-only) password**. Broker and prop accounts use the same MT5 connection path; this does not imply every company permits third-party connections. The account must support MT5, investor access and MetaApi's server discovery. MT4, cTrader and proprietary prop platforms are not supported by this connector.

1. Open **Cloud setup** once and save your MetaApi API access token and preferred region. The token needs provisioning and account-read permissions; account-scoped tokens may not suffice. No local MT5 or Python installation is needed. The setup status returns only whether a token exists and its region.
2. Enter server, login and investor password. Read the credential-transfer and possible MetaApi service-charge notice and explicitly accept it. Click **Connect**. This can create a billable cloud connection; it is not a free connectivity test.
3. TraderApp searches for an exact existing login/server first. It may reuse that cloud session; in that case the newly entered password is not revalidated or applied. Change an existing cloud password in MetaApi. For a new connection the app submits the credentials to MetaApi's documented creation endpoint. A definitive credential rejection clears that failed attempt so corrected credentials can be submitted. Pending provisioning has a retry state; retrying preserves the transaction ID and original payload to avoid duplicate creation after timeouts or restarts.
4. Balance, equity, open positions/floating P&L and imported closed history appear after a successful read-only check and synchronization. Use **Sync now** or an optional refresh interval while TraderApp is running. Displayed amounts are snapshots with timestamps, not continuous tick streaming.

Main encrypts the gateway token, account credentials and pending provisioning payloads with Electron safeStorage. Passwords are removed from the local provisioning record once a remote account ID is obtained. Tokens never appear in read IPC or logs. Provisioning uses only documented account search/read and creation endpoints on a fixed host; the trading-data adapter remains GET-only. No broker order, transfer, withdrawal or remote deletion calls exist. **Disconnect** and **Forget cloud setup** are local actions and do not cancel MetaApi service charges; undeploy/delete the remote instance in MetaApi separately. Forgetting the setup token leaves existing account sync credentials intact until each account is disconnected. An unresolved provisioning receipt remains encrypted locally (including its original request until creation is confirmed), so resuming cannot accidentally create a duplicate paid instance.

Broker portfolios now show identity, broker balance, equity, floating P&L, open-position count and refresh controls in a dedicated surface. Binance and Bybit use locally bundled brand marks. **Binance remains Spot-only:** holdings and executions, without futures positions. **Bybit Unified** additionally reads open positions for selected Linear (USDT/USDC settlement) and Inverse categories, with entry/mark prices and unrealized P&L. These positions are independent of historical symbol filters; unsupported or not-yet-fetched data is shown as unavailable, not zero. Inverse P&L remains in the contract's settlement asset and is never labeled USD without evidence. All exchange values preserve decimal strings.

References: [MetaApi creation and idempotency](https://metaapi.cloud/docs/provisioning/api/account/createAccount/), [account discovery](https://metaapi.cloud/docs/provisioning/api/account/readAccounts/), [Bybit position reads](https://bybit-exchange.github.io/docs/v5/position). No live credentials, cloud purchases or broker transactions are used during automated verification.

Validation for 0.4.0 (2026-10-19): **1,541 unit tests across 65 files pass**, production TypeScript/Vite build passes, and ESLint reports zero warnings. All thirteen desktop smoke suites pass, including the new server/login/password form, explicit consent, encrypted setup, pending-request replay, broker balances/open positions, and Bybit derivatives snapshots. Day/Night layouts and RU/KK were visually checked. The packaged Windows executable now also passes `npm run test:packaged`: ASAR startup, native SQLite/migrations, new cloud IPC, bundled brand logos, analysis worker, renderer isolation and restart persistence. This supersedes the previous release's packaged-startup limitation; no Windows security settings were changed.

**Distribution status for this build:** the NSIS installer did not finish: its generated uninstaller helper failed to start with `spawn UNKNOWN` on two standard build attempts. The incomplete helper is not an installer and is not distributed as one. The verified desktop bundle is delivered as **`release/TraderApp-0.4.0-Windows.zip`** instead. Extract the entire archive and run `win-unpacked/TraderApp.exe`; keep its adjacent files and `resources` folder together. No Node/Python installation is required for cloud/exchange connections. The ZIP build still stores normal application data in `%APPDATA%/TraderApp` and is unsigned. Installer generation remains a distribution TODO; application functionality and packaged startup checks pass.

## Manual accounts and trade accounting (0.4.1)

Accounts → Manual journal → Create account: enter your currency and starting balance **before the trades you will record**. Do not enter today's balance and then add all earlier profits again. No MetaApi token, service subscription, MT5 terminal or broker credentials are needed for this mode.

Select the account and choose Record trade. Enter the instrument, Buy/Sell, executed entry and exit prices (or a manually observed current price for an open position), lots and local opening/valuation time. The form shows the numeric calculation before confirmation. Each record snapshots its valuation settings.

- Linear Forex/CFD contract: signed price difference × lots × contract size × conversion rate.
- Tick-valued contract: signed price difference ÷ tick size × tick value per lot × lots × conversion rate.
- Net P&L = gross P&L − total entry/exit commission − other fees + signed swap. Costs are in account currency, commissions/fees are positive charges; swap can be positive or negative. Actual bid/ask fill prices already include spread.
- Closed net P&L updates the existing account balance, balance curve, archive, calendar and statistics. Editing replaces the contribution; deleting this journal record removes it. Open net P&L affects the displayed equity, not the realized balance. Quotes do not update automatically. Equity is not free margin.
- Reference instrument specifications are editable for each record. Verify your broker's contract/tick values and valuation-time FX rate (one unit of profit currency equals this many account-currency units). No implicit USD/USDT conversion. Inverse, bond or other special calculation modes require an explicit gross-profit override from the broker statement. Partial exits should be recorded as separate closed portions, with commission allocated once.
- Directly recorded executions are unplanned/needs-review; recording them does not fabricate a pre-trade checklist. Use Daily Plan for planned trades. Gross overrides from later archive edits remain authoritative in the manual ledger. Soft archive hiding still retains the financial record; delete in Manual journal to remove its balance contribution.

Implementation: shared/manualLedger.ts; src/domain/manualLedger.ts (exact rational price arithmetic and integer monetary costs); electron/manual-ledger.ts; migration 013_manual_ledger.ts; typed ledger:list/save/delete IPC; src/features/accounts/ManualLedger.tsx. The main process recomputes submitted results and checks ownership/revisions. Broker-connected accounts cannot be modified through these operations.

Tests: npm test; npm run lint; npm run build; node scripts/manual-ledger-smoke.mjs. The desktop test uses an isolated temporary profile and checks costs, open equity, closing, editing, deletion, RU/KK and restart persistence.

Validation for 0.4.1: 1,568 tests in 67 files pass; TypeScript/Vite build and ESLint (zero warnings) pass. All 14 desktop smoke suites pass. The final packaged 0.4.1 executable additionally passes the manual-ledger smoke (including the final instrument-prefill correction) and the packaged-app regression smoke. These tests use temporary profiles, never real broker credentials.

Distribution: release/TraderApp-0.4.1-Windows.zip. Extract the whole ZIP and run win-unpacked/TraderApp.exe. Existing %APPDATA%/TraderApp data migrates in place to schema 13. The previous NSIS installer limitation remains; this release is a verified desktop bundle, not a newly validated installer. To produce a byte-verified ZIP after npm run package:dir, run pwsh -File scripts/package-zip.ps1 (refuses to overwrite an existing archive).

## Markets and rounded glass interface (0.5.0)

**Markets / Рынки / Нарықтар** groups 18 assets into crypto, metals, energy and currencies. Cards include local SVG logos, prices, change percentages, sparklines, source timestamps and freshness states. Search and persistent favorites keep the board compact. Select a card for a 24h / 7d / 30d chart. No API key, broker login or deposit is needed for this board.

- Crypto: [Binance public market-data endpoints](https://github.com/binance/binance-spot-api-docs/blob/master/faqs/market_data_only.md), prices and rolling 24h changes, REST polling every 30 seconds while the page is visible. Prices are in USDT.
- Gold, silver, platinum, palladium: [Gold API](https://gold-api.com/docs) latest USD price per troy ounce. Its free endpoint has no historical candles: the app accumulates actual minute observations while Markets is open. The chart starts empty; a 24h percentage appears only with a real observation near 24h ago. Gaps are not filled with invented prices.
- WTI, Brent, natural gas and EUR/USD, GBP/USD, USD/JPY: [FRED](https://fred.stlouisfed.org/) daily published observations, **delayed, not live**. Dates and the daily badge remain visible. Changes compare the last two published observations, not a rolling 24h period. Oil/gas source: EIA; currencies: Federal Reserve Board.

Network requests run only in Electron main, through allowlisted public hosts, bounded responses/timeouts and typed IPC. SQLite migration 14 stores the latest quote cache and 32 days of metal observations. Errors retain the last known value and visibly mark it stale; no fabricated quote or percentage is shown. Market reference prices never recalculate account balances. Regional/provider outages may prevent an individual feed from updating.

Shared styling in `src/glass.css` adds rounded glass panels, violet/blue accents, compact controls, light/dark themes and reduced-motion/transparency fallbacks. Optional explanations use keyboard-accessible **Info** disclosures; errors and credential-consent notices remain visible. The sidebar still expands on hover/focus and supports pinning.

Run `npm run test:markets` after building for isolated Electron checks of categories, search, favorites/restart, charts, source disclosures, RU/KK and both themes at 900px. Its screenshots use explicitly synthetic test fixtures; production never imports these fixtures.

Verification for 0.5.0 (2026-10-20): 1,590 unit tests across 69 files, production TypeScript/Vite build, ESLint with zero warnings, all 14 feature smoke suites, Markets desktop smoke, and the all-page theme/navigation/responsive suite passed. All 18 public feeds returned parsed quotes during a live read-only check. The NSIS setup wizard was inspected through its account-scope and folder-selection pages without modifying the existing installed app.

Packaged-runtime limitation on this machine (0.5.0): the final `TraderApp.exe` launch was blocked by Windows Device Guard before the app started. Both the installer and application are unsigned. The NSIS build and folder-selection wizard were verified, but the final packaged-runtime smoke could not complete. No Windows security setting was changed or bypassed. Distribution to policy-managed computers requires an appropriately trusted code-signing certificate and/or administrator-approved deployment. The source/build Electron smoke suites above passed.

## Manual-first update (0.6.0)

Accounts now opens directly into manual bookkeeping; optional broker/exchange connections remain collapsed. Create as many XM, Binance, Bybit or other accounts as needed, enter the actual starting balance and currency (KZT by default), and select the correct account before recording a trade. Existing history is preserved.

Trade records now include a strategy, optional stop loss and editable pip/point size. Signed distance is price difference divided by pip size, adjusted for buy/sell direction. Costs and conversion remain explicit. Binance/Bybit manual accounts default to BTCUSDT with contract size 1 for linear quantity-based calculations. This does not model inverse contracts automatically. Saved open positions affect equity; closed net results affect balance. The app never executes an order.

Entry forms automatically show mistake reminders plus missing-strategy, missing/invalid-stop, zero-balance and excessive-risk warnings. Personal mistake counts come from historical tags; reminders are not automatic findings of FOMO or other behavior. Invalid stop direction blocks saving; risk warnings still allow documenting an already executed trade. The mandatory plan wizard retains its existing pre-trade limits. Original money risk is frozen on the first available stop calculation, including entered costs.

Strategy list cards show an icon and short name. New protected Crypto breakout / Crypto pullback checklists can be cloned for Binance or Bybit. These are discipline templates, not automatic trading algorithms; analysis bindings remain explicit. Russian, Kazakh and English are available in the top bar and Settings. User-authored text remains in its original language.

Build the folder-selectable Windows installer with `npm run package:win`; output: `release/TraderApp-0.6.0-x64-Setup.exe`. Updating preserves the existing app-data database. Close TraderApp before installing. The app is unsigned; deployment on policy-managed Windows machines may require administrator-approved signing/deployment (see the packaged-runtime limitation above).

Verification for 0.6.0: 1,603 unit tests passed. Production TypeScript/Vite build and ESLint passed. Manual-ledger desktop checks cover cost arithmetic, open equity, edits/closing/deletion, restart persistence, RU/KK/EN, multiple venues, crypto strategy/stop/pip persistence and automatic excess-risk reminders. Account CRUD, strategy CRUD/reordering and analysis regression suites also passed.

**Installer build blocked (0.6.0, 2026-10-20):** Windows Code Integrity event 3077 blocked the unsigned temporary NSIS executable during `computeScriptAndSignUninstaller`, so `package:win` could not finish. The incomplete 174,057-byte Setup was removed to avoid distributing it as an installer. No final 0.6.0 Setup is available from this build. The source and production app build are ready; completing distribution requires a signing/deployment route approved by the machine administrator. No code-integrity policy was disabled or bypassed.

Final desktop regression: all 14 feature smoke scripts passed, including optional broker/exchange connections and the new English crypto manual-entry scenario. Test profiles and synthetic credentials were isolated from the user's installed application. The existing installation was not replaced.

## Account hub restoration (0.6.1)

Binance and Bybit API panels are again primary, visible account destinations with their existing logos, balances/equity, open positions and execution history. Manual accounts are a separate button, not a replacement for API connections. The last selected account section is remembered. No database rows or credentials are removed by this UI update.

New Bybit connections default to Spot + linear derivatives; inverse derivatives remain selectable. Existing connection scopes are retained. Bybit shows the exchange-reported Unified wallet/equity snapshot and selected derivative positions. Binance retains the previous **Spot-only** connector: Binance Futures and a combined Spot/Futures valuation are not implemented. Executions remain fills rather than fabricated closed-trade profit statistics. Different Binance assets are not summed without a valuation source.

Start the updated production build from this project with `npm start` after closing the old app. The installed Windows executable is not replaced by a source build. The Windows signing-policy packaging limitation documented above still applies.

0.6.1 validation: 1,603 unit tests across 70 files, production build and ESLint passed. Isolated Electron exchange smoke verified visible provider buttons, retained encrypted API connections while switching to manual accounts, balances/equity, derivative positions, history pagination, sync and restart. Manual-ledger and account CRUD smoke suites passed as well. No live account credentials were read or changed during these tests.

Account-card follow-up: the first provider card is now Manual accounts, opening manual balance and trade entry directly. The former broker/prop overview card is removed; a remembered `xm` tab redirects to manual accounts. Binance/Bybit panels, API storage and synchronization are unchanged. Existing broker records are preserved in the account ledger rather than deleted.

### Market watch cards and monochrome appearance
Analysis now keeps up to four instrument/timeframe cards locally. Each card groups the saved strategies with assigned analyzers, directional estimates with sample size/confidence, and planned R:R. Flip to details for entry/SL/TP, historical results and detected price zones. Model assignments remain editable above the cards.
Analysis is mounted once for the application lifetime, including when other pages are open. Saved cards start monitoring on launch. Enable the bell to unlock audio; the preference and volume survive restart, and a user gesture can be required to unlock audio again. A Test sound button verifies playback. Fresh signals on the latest closed candle produce a global clickable toast, a card notice, a short chime, and a bounded recent-alert list. Initial history, repeated updates, future bars, and delayed historical signals stay silent. Alerts never send orders. Binance uses streaming; Forex refreshes REST data once a minute and remains subject to provider key, coverage and quota limits. Failed cards retry after one minute. In 0.6.4, × hides the window to the system tray and monitoring continues. Use the tray's Quit completely command to exit. The computer must remain awake; no Windows service is installed.
The workspace uses neutral black/white surfaces. Chart appearance controls select candles or a close-price line, allow custom up/down colors, and persist per pane. Defaults are white/black in day mode and white/red at night. Overview P&L and outcome colors retain green/red semantics. The sidebar mark is now a monochrome candlestick symbol.
Compact cards show model, direction, target-before-stop estimate with sample size/confidence, and R:R. The 3D flip reveals setup levels, historical statistics and zones; hidden faces cannot receive focus, and reduced-motion preferences are respected. Model/session settings refresh in the background. Text checklists do not compile into new algorithms: each saved strategy uses its assigned SMC/ICT/SNR analyzer.

The original model's evidence filter remains in the expandable model details. Its in-sample thresholds are heuristics, not a verified improvement in win rate. Raw pattern detection no longer drives the watchlist's sound: the staged confirmation workflow below does.

### Zone → liquidity sweep → structure confirmation

Analysis cards monitor their saved higher timeframe and a selectable lower confirmation timeframe. Defaults: M5→M1, M15→M1, H1→M5, H4→M15, D1→H1. M1 cards can still show their original analysis but need a higher main period for staged confirmation. Change the confirmation period on the reverse side of a card; this resets its sequence silently. At most four cards plus four chart panes use twelve bounded market subscriptions. Forex uses separate minute polling requests per timeframe and consumes the provider's quota.

`src/domain/entrySequence.ts` implements a causal state machine, separate from the original single-timeframe analyzer signals:

1. A **closed lower-timeframe candle** touches an active directional FVG/order block or a confirmed SNR support/resistance level observed from a completed higher-timeframe snapshot. Session shading, equilibrium and premium/discount areas are not entry zones.
2. A later candle sweeps the latest already-confirmed local low (buy) or high (sell), then closes back across it. Local pivots need two candles on each side and must be known before the sweep candle. The opposite confirmed pivot is frozen as the structure-break level.
3. Another candle closes across that opposite pivot with a body in the intended direction. The card displays the close as an **entry reference**, the sweep extreme as SL and a 2R TP. There is no assumed fill, order placement, spread or commission adjustment.

Each stage produces a distinct chime and a global notification even while another page is open. Correlated strategy events on the same card/stage are grouped into one sound. History on startup is silent; recovered history advances state but only a fresh final bar can notify. Repeated candles do not repeat events. Each zone is used once per application session; reloading resets monitoring. The timeline and captured levels are available behind the card. A close through the zone before the sweep, a breach of the sweep extreme, or missing lower-timeframe bars cancels the pending sequence. Waiting expires after 24 bars; a ready reference expires after three further bars or touching its SL/TP. Stale/disconnected data is explicitly shown as unavailable.

This is a mechanical confirmation workflow, not a full discretionary ICT curriculum or a guarantee of a winning trade. It does not inherit the original analyzer's killzone gate or its backtest statistics; those statistics remain separately labelled in expandable details. The new three-stage sequence has **not** been calibrated or validated out of sample, so no probability is assigned to it. Keep the app running and enable/test the bell. Closed-candle confirmation and Forex polling introduce deliberate latency.

Validation: `src/domain/entrySequence.test.ts` covers buy/sell sequences, chronological availability, pivot confirmation, wick-only breaks, duplicates, expiry, invalidation, gaps and stale replay. After `npm run build`, run `node scripts/entry-sequence-smoke.mjs` for an isolated Electron scenario with synthetic prices, the real analyzers, background stage notifications and audio scheduling; no broker credentials or live trades are used.

Validation: all 1,610 tests across 72 files pass, including 362 targeted checks for analyzer patterns, backtest isolation/no look-ahead, model caching, closed bars, UTC Forex timestamps, and alert freshness/deduplication. Session tests now explicitly distinguish UTC test fixtures from Astana defaults; Forex IPC tests use mocked REST instead of relying on the old stub or a real network. Tests verify behavior, not future profitability; model estimates use the existing historical sample and zero-cost backtest assumptions. Run `node scripts/watchlist-smoke.mjs` for an isolated Electron check including page navigation, background signals and audio scheduling. Source builds do not replace an installed executable; launch this build with `npm start`.

### Strategy mini courses and the session clock
Opening a strategy now shows a four-part lesson: idea, annotated chart, risk/R example, and practice with a quiz and that strategy's actual rules. SMC, ICT, SNR, crypto breakout and crypto pullback have distinct courses; custom strategies use a general rule-building lesson. Russian, Kazakh and English are supported. The original SVG teaching illustrations are synthetic examples, not market screenshots or live recommendations. The glossary covers structure, BOS/CHoCH, OB, FVG, sweeps, premium/discount and R. Lessons explicitly distinguish manual checklist rules from the implemented analyzers; ICT currently accepts any enabled session, not a separate canonical killzone calendar. CME references explain general support/resistance and position sizing; the app-model explanations document this implementation.

The header clock uses the **same saved UTC offset** as the session schedule, with the offset shown beside the time. Saving session hours updates the header immediately, without navigation or restart. All overlapping active sessions appear with individual countdowns; starts are inclusive and ends exclusive, including overnight windows. No saved schedules are overwritten. These are fixed-offset user schedules, not automatic daylight-saving or exchange-holiday calendars. Click the session text to open Settings. `node scripts/course-session-smoke.mjs` checks the lessons and actual Settings-to-header transitions in an isolated Electron profile.

Validation for this update: 1,619 tests across 73 files pass, including configured clock formatting and protection against stale settings reads overwriting a newly saved schedule. TypeScript, production build and ESLint pass; the isolated Electron smoke covers all course types, the quiz, languages and session boundaries.

### Your in-app AI companion: name, trading skins and voice

The AI companion is a movable, animated character on every page. There is no assigned personal name: enter your own in **Settings → AI companion → Character & voice** (up to 32 characters). Choose one of six original trading skins: Terminal, Bull trader, Bear trader, Quant analyst, Gold desk, Crypto explorer. Names, skins and voice settings persist in migration 018's separate preferences table; existing keys, conversations and account data are preserved. Click to chat; drag or use arrow keys to reposition. Position and the most recent 80 messages survive restart. The panel also has a position reset and confirmed local-history deletion. Russian, Kazakh and English are supported. Text is rendered as plain text, never executable model-generated HTML.

Choose the provider later if needed: the default is **not connected**, with no fabricated AI replies or automatic paid requests.

- **OpenAI API:** enter an API model name available to your account and an API key in the connection panel. Requests use the official [Responses API](https://developers.openai.com/api/docs/guides/text), `store: false`, a bounded output, and an allowlisted application-action tool (chat requests only). API billing is separate from configuring a ChatGPT subscription. The key is encrypted in the main process with Electron `safeStorage`; unavailable secure storage is an error, never a plaintext fallback. Delete the saved key independently from chat history.
- **Local Ollama:** install/run [Ollama](https://docs.ollama.com/api/chat), download a model, and copy its exact name from `ollama list` into the model field. Only `http://127.0.0.1:11434/api/chat` is used. No cloud key is sent. Speed and quality depend on the downloaded model and computer. No model is installed automatically.

Click **Today’s market**, **Explain a strategy**, **Explain my signals**, or type a question. The main process reads saved strategy descriptions/checklists, session settings and actual public market snapshots. Live analysis cards contribute their symbol/timeframe, data availability, staged confirmation progress, levels, and bounded original analyzer details. Context includes observation times and provider errors: FRED data is daily, not a live Forex feed. The assistant has no independent news/browser feed and cannot see chart images. Voice questions are transcribed to text first. It explains the implemented rules, including their limitations; it does not train, rewrite or improve an analyzer automatically and cannot execute any account/trading operation.

**Data disclosure:** a request sends the typed message, up to ten recent messages (4,000 characters each), bounded saved strategy text (up to 20 strategies / 24,000 characters), public quotes and up to four analysis-card snapshots to the selected provider. Bounded account names/currencies, today’s plan notes, local economic events, personal calendar notes and archived signal summaries are also sent for application commands. Account credentials, balances, journal entries and screenshots are not automatically included. Do not paste secrets into chat. A reply records provider, model and context capture time; quote observation times remain distinct from capture time. Local conversation storage is ordinary SQLite text, while the API key is encrypted separately. `store: false` is not a promise of zero provider retention; the provider's data policy still applies.

The optional **automatic daily briefing** is off by default. When enabled it runs at most once per local date after the chosen hour, using the saved session UTC offset. TraderApp must remain running and the computer awake. A global check runs every minute even when another page is visible. Each daily attempt is recorded before network access, survives restart/history deletion, and is not retried automatically after failure; use the explicit briefing button to retry. Changing settings does not reset today's attempt. New replies get a character badge. Text chat includes stop/cancel, a two-minute timeout and safe errors for authentication, quota, model, network and invalid responses.

**Voice input:** Select local Whisper (default, no API key) or optional OpenAI transcription in Character & voice. Local setup is described below. Enable microphone access, press Speak, then finish and review the transcript. Name listening sends addressed requests automatically, with previews before writes. Audio is bounded to 4 MiB / 60 seconds, kept in memory and never written to disk. Local recognition has a three-minute timeout, cloud recognition one minute; both support cancellation. Local mode never falls back to OpenAI. Microphone access is restricted to the trusted app frame; camera access is denied. Windows must permit desktop microphone access.

**Spoken answers:** choose an installed local Windows voice, speed (0.5–2×), pitch (0.5–2), volume (0–100%) and Test voice. The speaker button reads a particular reply. Optional automatic reading speaks new replies, including daily briefings, but never replays conversation history on launch. Stop voice cancels playback; recording also stops playback to avoid feedback. Only `localService` voices are used through [SpeechSynthesis](https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis); no cloud TTS charge applies. Availability/pronunciation depends on installed voices, especially for Kazakh. Missing voices show an explicit message rather than silently selecting an unrelated language. Add voices in Windows language/speech settings. The UI identifies these as synthesized voices. Optional name listening is described below; it uses the selected speech engine and matches the configured name after transcription.

Architecture: `shared/assistant.ts` defines typed IPC; `shared/assistantPersonalization.ts` validates appearance/audio preferences; `electron/assistant.ts` owns secrets, context, provider adapters, transcription and history. Migrations 017–018 add isolated assistant tables. `src/store/assistant.ts` shares state across pages; `AssistantCompanion.tsx`, `Character.tsx`, `PersonalizationForm.tsx` and `useAssistantVoice.ts` own the UI and recording/playback lifecycle.

Validation before the command/archive extension: 1,730 tests across 77 files passed, including 73 assistant/audio tests. Unit coverage includes migration/preservation, preference validation, secure storage, context minimization, provider formats, bounded transcription, cancellation/timeouts, daily deduplication, microphone permission boundaries, IPC trust and errors. `node scripts/assistant-smoke.mjs` checks the real Electron UI with a temporary profile, actual MediaRecorder on Chromium's fake audio device, and synthetic transcription/model/speech playback responses (no API charges or real microphone recording). It checks naming/skinning persistence, microphone opt-in/release/discard, transcript review, voice selection/automatic reading and no history replay. `npm run lint` and `npm run build` pass. Actual speech recognition quality and audible output require testing with the user's key, microphone and installed voices. Building sources does not replace an already installed Windows copy or create a signed installer automatically.

### Name listening, application commands and signal archive

In Character & voice, set your chosen name, enable microphone access and separately opt in to name listening. Prepare local Whisper or explicitly select OpenAI and configure its API key. Press Start name listening once per session. Speech segments, including ambient speech without the name, are transcribed by the selected engine: locally in Whisper mode, remotely and potentially charged in OpenAI mode. Silence is filtered on-device; audio is ephemeral and unaddressed text is discarded. Enable only with nearby people agreeing. The visible pause button stops capture. Sessions end after 30 minutes and must be restarted explicitly.

Say “Kaito, write today’s plan…” using your configured name, or say the name first, wait for the listening response, then speak within 12 seconds. A 1.4-second quiet interval ends a segment (maximum 60 seconds). Matching requires a complete name at the start, optionally after a greeting; simple Latin/Cyrillic name transliteration is supported. Listening works across app pages and window blur, pauses for chat/transcription/playback, and stops on opening assistant settings, disabling consent, microphone errors or app exit. There is no system service while TraderApp is closed. A noisy room, an unsupported language/voice, recognition latency or an incorrectly transcribed name can cause missed/false activation. Actual speech quality is not guaranteed.

The main process exposes one bounded application tool through [OpenAI function calling](https://developers.openai.com/api/docs/guides/function-calling) or [Ollama tool calling](https://docs.ollama.com/capabilities/tool-calling); choose a tool-capable model. Supported commands:

- Open any existing application section. This is immediate and cannot dispatch arbitrary IPC or code.
- Append the user’s dictated text to an account’s daily plan. An existing plan’s rules, limits and notes are preserved. A new plan requires the account, maximum trade count and daily loss limit in that account’s currency; missing details must be clarified. The assistant does not invent trading/risk limits or automatically complete trade-entry checklists.
- Add a dated personal calendar note. These are distinct from economic-news events, have a day indicator, appear in the day drawer, and can be deleted there.
- Explain saved strategies, currently available monitored signals, today’s plan and locally entered/imported economic events. There is **no independent live news search** in this version; missing data is not represented as current news.

Writes first create a persistent preview with the full date/content. Check it, then click Save or say “Kaito, save” / “Кайто, сақта” / “Кайто, сохрани”. A bare confirmation also works in text chat or the short post-name listening window. Confirmation executes locally without another model request. Cancellation, expiry after 30 minutes, per-draft idempotency and existing-plan revision checks prevent duplicate/stale writes. Navigation is immediate; other arbitrary app changes, account/credential management and broker orders are not exposed. Chat deletion cancels pending drafts. Auto daily briefings cannot invoke actions.

**Analysis → Signal archive** persists fresh zone/sweep/entry events from every monitored card, even on other pages and with sound muted. Migration 019 adds the archive, personal notes and action drafts; existing financial records are unchanged. Event identities include market, symbol, timeframe, confirmation timeframe and the stable strategy event ID, so retries/restarts do not duplicate the same event. Failed writes remain queued in memory with a visible warning and 15-second retries while the app is running; do not close the app while it reports unsaved signals. Persisted history survives restart; history before this feature or while the app was off is not reconstructed.

Filter the archive by date (up to 366 days), paginate 50 events at a time, and inspect daily counts of zone touches, sweeps, entry confirmations and BUY/SELL entry references. Day boundaries use the saved session UTC offset. Counts are **not** realized trade outcomes, a win rate or a calibrated probability. Changing the offset regroupes the same timestamps without changing recorded events.

Validation: all 1,768 tests in 80 files pass; `npm run lint` and `npm run build` pass. Unit coverage adds wake-name boundaries, silence detection, migration preservation, action validation/confirmation/expiry/idempotency/conflicts, tool formats, calendar visibility and signal deduplication/pagination/local-day aggregation. The assistant Electron smoke additionally checks non-addressed speech being ignored, name commands across navigation, preview before save, spoken confirmation, calendar navigation and archive persistence. All speech/model responses in that smoke test are synthetic; it does not certify a real provider or microphone.

### Manual prop accounts and profit payouts

Open **Accounts → + Prop account**. Enter initial capital/currency, company, phase and current payout-period start date. Example defaults are 14 days and an 80% trader share; verify and replace these with your firm's actual conditions. Configure daily loss (initial capital or start-of-day balance), static or recorded-closing-balance trailing overall drawdown, profit target, per-trade risk, minimum trading days and the firm's fixed UTC offset/day-reset hour. Additional terms can be recorded as notes. Prop accounts remain manual; Binance and Bybit connections are unchanged.

Within an account, open **3/3 signals** and select a confirmation, or choose it in **Record trade**. The saved signal is preserved with the trade; only matching instrument/direction signals issued before execution are accepted. Enter actual entry/exit or current mark, size, conversion rate, commissions, fees and signed swap. Open results affect equity only. Closing replaces floating P&L with one net realized result in the account, Overview, trade archive and the Journal's executed-trades section. Selecting a signal never creates profit or marks a post-hoc record as a pre-trade plan.

At the payout date, **Record payout** shows the full account withdrawal and both shares. Example: $5,000 capital + $1,000 net profit → $800 trader + $200 firm; the full $1,000 leaves the trading balance, leaving $5,000. Confirm only a payout already approved by the firm. The app records it locally and sends no money. It requires positive realized profit, the configured date/minimum days/target, no open positions and no recorded limit breach. Cash deposits are excluded from trading profit. Extra cash and prior losses can mean the remaining balance differs from initial capital; the confirmation shows the exact amount. The new period begins after the payout, without deleting old trades. Completed financial periods and their payout records are locked against alteration; review notes remain editable. Repeated/stale confirmations are rejected.

All accounts are shown on Overview independently of its performance filter, including saved exchange snapshots. Exchange assets/currencies are not blindly added together. Risk warnings are advisory: manually update open valuations. Historical intraday equity peaks/troughs, live broker compliance, DST changes, news/weekend restrictions and rules entered as free text are not automatically verified. Supported trailing calculations use recorded closing balances, not tick-by-tick equity. A signal or displayed limit is not protection from loss or proof of payout eligibility at the firm.

Migration 020 adds prop-account rules, payout periods and immutable trade-signal snapshots. Tests: `npm test`; UI flow in an isolated profile: `node scripts/prop-accounts-smoke.mjs`.

### Binance USD-M (0.6.7)
Accounts → Binance → reconnect an existing connection (same account) → select Spot and USD-M Futures. Read-only API keys only; never enable withdrawals or trading. Futures uses fixed signed GET endpoints on fapi.binance.com: /fapi/v3/account, /fapi/v3/positionRisk, /fapi/v1/userTrades, /fapi/v1/income. Spot is preserved. Futures wallet/equity/available balance remain separate by asset. Open positions include hedge-side, entry, mark and unrealized P&L. Execution rows include realized P&L and commission; income includes funding, commission, realized P&L and transfers. Do not subtract execution commissions from income a second time. Income is a deduplicated rolling 1–90 day snapshot; stored executions remain in SQLite. Historical futures symbols are discovered from income and positions as well as the configured symbols. Bounded pagination reports incomplete coverage. Values update on Sync; no order, leverage, transfer or cancellation endpoints exist. Portfolio Margin is not supported. Private account access depends on Binance key permissions and regional availability; authentication failures preserve the previous snapshot rather than reporting zero balances.

### ICT 2 strategy
Migration 021 adds a separate protected, cloneable ICT 2 template and analyzer binding without modifying existing strategies. Supported working timeframes: M5, M15, H1, H4 (each analyzed independently, not automatic four-timeframe consensus). The deterministic model requires 8-bar compression (range <= 3 average candle ranges), a one-sided sweep and reclaim, a later displacement close across the opposite boundary with body >= prior eight-bar average range, and a still-later OB/IFVG rejection inside a configured session. Stops use the sweep extreme; RR uses analyzer settings. A 24-bar timeout or sweep-extreme violation cancels a setup. IFVG requires a close through the original FVG far boundary; a wick alone does not invert it. Confirmed internal pivots are shown as context and marked consumed after a sweep. Killzones use enabled session windows and their timezone, not inferred institutional activity. The independent lower-timeframe 3/3 tracker accepts OB/IFVG zones only while ICT 2 has distribution-level context. Confluence scores are not probabilities. No orders are sent. Mini-course and checklist are available in ru/kk/en.

### Trading knowledge reference (0.6.9)
Strategy mini-courses include a searchable, categorized RU/KK/EN glossary covering every acronym in the supplied trading sheet, plus the initial monetary risk unit R. The assistant retrieves exact acronym/full-name matches before fallback course definitions, keeping requested terms within the local-model reference budget. This is retrieval grounding, not model fine-tuning and not new market detectors. NFP/CPI/FOMC/PCE/GDP/PMI definitions never imply live calendar data. ATR describes volatility rather than direction; EMA requires period and initialization; OHLC liquidity concepts cannot prove actual stop volume or institutional participation. Macro terminology references: https://www.federalreserve.gov/monetarypolicy.htm and https://bea.gov/help/faq/509 .

### Confirmed chart evidence and entry alerts (0.6.10)
SMC/ICT now expose close-confirmed IFVG zones and confirmed swing-based BSL/SSL proxies alongside OB/FVG, BOS/CHoCH and equal-high/low pools. ICT 2 includes structure/liquidity evidence while retaining its independent PO3 logic. Analysis details list active zone counts separately from historical structure events and show price ranges. A zone is not an entry: staged confirmation requires a known active zone, a later LTF sweep/reclaim, then a later close across a preconfirmed opposite pivot. Each step uses a different completed candle. Pending sequences cancel when their zone is removed/changed; ICT variants also require an enabled session on the confirmation candle. Renderer sounds and native entry notifications share a gate validating ordered stage timestamps, liquidity/structure and directional SL/TP. Zone and sweep events remain in the archive silently. Initial load/recovered historical bars do not replay audio. Statistical quality belongs to the original analyzer, not the separate 3/3 sequence; no profitability guarantee or automatic order execution. Macro/news filtering is not added by this change.

### ICT 2 fixed multi-timeframe confirmation (0.6.11)
Analysis monitors ICT 2 once per unique instrument, separately from the selectable ICT 1/SMC/SNR card. The fixed route is H4 + H1 direction (latest confirmed close-based BOS/CHoCH from the structure analyzer) → M15 PO3 active OB/FVG/IFVG zone in the same direction → M5 touch, later sweep/reclaim, later structure-close confirmation. Neutral/disagreeing higher directions, missing/stale/error data or disabled sessions block alerts. Closed H4/H1 snapshots cannot validate an M5 candle that opened before those snapshots were available. Connection/bias loss clears pending confirmation; recovery starts silently. Worker refreshes pause evaluation until current results arrive. Old single-timeframe ICT2 analysis remains an internal model; its historical win rates are not presented as the performance of this four-timeframe sequence. The strategy course describes the new route. ICT 1 is unchanged.
The extra H4/H1/M15/M5 feeds use provider requests and are subject to API quotas. Watchlist instruments are deduplicated for ICT2, and the bounded IPC subscription allowance accommodates four watchlist instruments plus chart panes. No trading operations are added. Validate on demo data; pattern confirmation does not guarantee profit.

### Trading journal visual update (0.6.12)
The reference-inspired workspace uses near-black surfaces, thin borders, compact controls and a coordinated light theme. Overview adds win/loss rings and currency-specific net P&L, with exact daily bars for the last 31 trading days (not differences of downsampled cumulative points). Journal has list and chart-gallery views with WIN/LOSS/BE labels, strategy and 3/3 links; gallery images come only from saved trade screenshots and missing images are explicitly labelled. Calendar previews show recorded instruments/outcomes, capped at three per currency per day; totals and day details still cover every trade. Search/date/tag filters are collapsible. No account balances, strategy rules or trading permissions are changed. Financial data remain separated by currency; no sample profits are inserted into user data.

### 0.6.13 — Market history recovery
Concurrent history requests now queue (8 active, 128 waiting) instead of reporting a false provider rate limit. Identical in-flight ranges are coalesced. Failed Binance history requests retry after the existing backoff; WebSocket connection events no longer hide history failures. Twelve Data quota cooldown is shared across symbols for the current key and releases after UTC reset. Actual provider quotas remain unchanged.


### 0.6.14 — Workspace redesign
Unified charcoal/light surfaces, a continuous sidebar and toolbar, contextual section navigation, understated underlined tabs, clearer card hierarchy, compact controls, and refreshed accounts, journal, calendar, strategy and signal surfaces. Dashboard scope details are available through Info. Trading calculations, live monitoring and account integrations are unchanged. Verified with isolated design smoke across all twelve modules, day/night, RU/KK, narrow layouts and keyboard navigation.


### 0.6.15 — Bottom dock and exchange scope
Five icon-only primary destinations now sit in a bottom dock; child pages stay in their section tabs. Shared help opens on hover, focus or click, and Escape dismisses it. Analysis archive, sound, history and model tools open in dialogs without stacked disclosure panels. Binance overview distinguishes empty Spot from unavailable snapshots and offers refresh. Existing Binance connections can add USD-M with saved credentials through a validated main-process action; scope and snapshot commit only on successful read and matching identity. A failed upgrade retains Spot. Existing strict read-only exchange permission checks remain active.

### 0.6.22 — Account protection and actual signal results

Overview → Account protection (KK: **Шотты қорғау**) contains Limits & positions, Signal validity, Signal vs trade and Strategy results. Migration 024 adds protection rules, daily latches, validity state and explicit execution links; existing account balances and trades are preserved.

- **Open risk:** Binance USD-M positions are matched against signed GET `/fapi/v1/openOrders` and `/fapi/v1/openAlgoOrders`. A matching full-size reduce-only/hedge STOP_MARKET or close-all stop provides estimated entry-to-stop and mark-to-stop losses, with editable fee/slippage reserves. Missing, partial, limit, or unreadable stops do not become zero risk. Manual stops remain unverified journal entries. These are estimates, not guaranteed fills or liquidation calculations.
- **Daily protection:** enable separately for each manual account or Binance settlement currency. The configured amount is a daily *net realized* loss limit (fees/funding included; transfers and floating P&L excluded), using the existing session timezone. Reaching it latches the pause until the next session day, including after restart; increasing the amount does not clear that latch. A protected account with incomplete/stale history also pauses entry alerts. Any such pause suppresses all new entry sounds, toasts, Windows notifications and Telegram posts; archives continue. This app cannot block Binance orders. Explicitly disabling protection disables its gate. Warning sound is configurable. Binance refresh attempts are sequential, normally every two minutes, with rate-limit backoff; snapshots older than three minutes are stale.
- **Signal validity:** current monitored prices are sampled every five seconds. Entry expires after three confirmation candles; distance beyond 0.5 initial stop distances marks a missed entry. A stop breach or subsequent candle closing through the zone invalidates it; reaching TP is labelled as a price event. Stale feeds cannot establish a fresh entry. Terminal statuses persist. The original Telegram message is edited when possible, without creating a new alert or historical backfill. None of these statuses is an actual trade result.
- **Actual execution:** select one complete opening/closing cycle of Binance USDT futures fills and explicitly review/select its funding. Quantities must balance exactly, with no reversal, reused fill or mismatched fee currency. Different hedge sides are rejected. Selection/review is required because historical fills cannot reliably infer which signal you traded. Latest 500 fills and funding records are offered. Already linked closed manual trades appear automatically. Unlinking removes the association, not exchange history.
- **Strategy results:** closed, linked actual trades only, separated by account, currency, strategy/analyzer, provider and timeframes. Net P&L, win rate, average net result and closed-trade drawdown include selected costs; samples under 30 trades are labelled. These results do not represent unlinked trades or intratrade equity drawdown.

Validation: `npm test`, `npm run build`, `npm run lint`; `node scripts/risk-desk-smoke.mjs`; `node scripts/entry-sequence-smoke.mjs --risk --telegram`; `node scripts/entry-sequence-smoke.mjs --blocked --telegram`; packaged smoke. All smoke fixtures use isolated profiles and mocked trading/Telegram data.


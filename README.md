<p align="center"><img src="docs/images/logo.svg" alt="InvestPro" width="480"></p>

# InvestPro

A cross-platform desktop and Android trading client for the **ClearStreet Trading API**,
built with **Tauri v2** (Rust core) and **React + TypeScript**. It has two modes: **Pro**,
a full order-entry terminal, and **Guided**, for newer investors, with a plan, practice
money, an optional AI coach (Claude) and short lessons.

**Website and downloads:** <https://maetek-technologies.github.io/investpro/> (source in
[`site/`](site/), published by `.github/workflows/pages.yml`).

![Tauri](https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-2024_edition-000000?logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)
![TanStack Query](https://img.shields.io/badge/TanStack_Query-5-FF4154?logo=reactquery&logoColor=white)
![Zustand](https://img.shields.io/badge/Zustand-5-443E38)
![Zod](https://img.shields.io/badge/Zod-4-3E67B1?logo=zod&logoColor=white)
![React Hook Form](https://img.shields.io/badge/React_Hook_Form-7-EC5990?logo=reacthookform&logoColor=white)
![Tokio](https://img.shields.io/badge/Tokio-async-000000)
![reqwest](https://img.shields.io/badge/reqwest-rustls-000000)
![SQLite](https://img.shields.io/badge/SQLite-bundled-003B57?logo=sqlite&logoColor=white)
![Vitest](https://img.shields.io/badge/Vitest-5-6E9F18?logo=vitest&logoColor=white)
![Prism](https://img.shields.io/badge/Mock-Prism_+_stateful-1F6FEB)
![pnpm](https://img.shields.io/badge/pnpm-12-F69220?logo=pnpm&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-24%2B-5FA04E?logo=nodedotjs&logoColor=white)
![Platforms](https://img.shields.io/badge/platforms-macOS_|_Windows_|_Linux_|_Android-lightgrey)
![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)
![License](https://img.shields.io/badge/License-Apache_2.0-D22128?logo=apache&logoColor=white)

> [!WARNING]
> **InvestPro places real orders with real money.** The app's order path is built
> around hard safety rules (see [Safety model](#safety-model)), but it is a solo hobby
> project with no warranty. Read [`docs/SAFETY.md`](docs/SAFETY.md) before you change
> anything that touches orders.

---

## Contents

- [What it does](#what-it-does)
- [Project status](#project-status)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Safety model](#safety-model)
- [Security model](#security-model)
- [Real-time model (poll-and-push)](#real-time-model-poll-and-push)
- [Getting started](#getting-started)
- [Running the app](#running-the-app)
- [The mock servers](#the-mock-servers)
- [Testing and quality checks](#testing-and-quality-checks)
- [Repository layout](#repository-layout)
- [Documentation](#documentation)
- [Conventions](#conventions)
- [Contributing (and working with AI agents)](#contributing-and-working-with-ai-agents)
- [Roadmap](#roadmap)
- [License](#license)

---

## What it does

InvestPro is a desktop (macOS, Windows, Linux) and Android (arm64, Android 7.0+ /
minSdk 24) front end for a ClearStreet brokerage account. It talks to the REST API
directly from a Rust core (there is no ClearStreet SDK and no WebSocket feed). On a phone
(below 768 px wide), every screen switches to a phone layout with a bottom bar and More
sheet, tables as cards, 48 px touch targets and a decimal keypad.

**Pro mode** (Phases 0–8):

- **Connect and key storage.** Paste a ClearStreet API key (JWT). It goes into the OS
  keychain (macOS Keychain, Windows Credential Manager, Linux Secret Service, or Android
  Keystore via `android-native-keyring-store`). On Linux without a Secret Service there is
  a passphrase-encrypted fallback file. Expiry is read from the JWT and warned about 7 days
  ahead.
- **Portfolio dashboard.** Balances, buying power, positions, P&L, exposure, portfolio
  history chart, account picker for multiple accounts, market status, session banners and
  a status bar that shows poller health and "last updated".
- **Markets, instruments and quotes.** Market hours, index tiles, economic calendar and
  headlines; search, instrument page with live ClearStreet quote, shortability and borrow
  rate; research (fundamentals, news, transcripts, analysts).
- **Options.** Option chains with live quotes, your option positions, exercise
  instructions and contracts expiring soon. OSI symbols are shown exactly as the API sends
  them (padding intact). Writing options is blocked.
- **Watchlists, screeners and alerts.** Watchlists with live quotes; screeners over
  ClearStreet's fields with company logos fetched via Rust, saved sort order, selective
  watchlist export and collapsible filters; client-side price and P&L alerts with desktop
  notifications (and a background `:watch` price-alert foreground service on Android that
  keeps watching even after the app is closed).
- **Charts.** A TradingView Advanced Chart widget in a **separate, permission-less
  window** on desktop (or `ChartActivity` on Android), for display only. Order prices
  always come from ClearStreet, not the chart.
- **Orders.**
  - An order ticket for every order type (`MARKET`, `LIMIT`, `STOP`, `STOP_LIMIT`,
    `TRAILING_STOP`, `TRAILING_STOP_LIMIT`), time in force and execution strategy
    (SOR, VWAP, TWAP, DMA), with field rules checked instantly in the UI and
    authoritatively in Rust.
  - Batches of up to 50 orders, previewed with ClearStreet's per-order results.
  - Submit only through a **native OS confirm dialog** raised by the Rust core, behind
    a **live trading switch** that is off at every launch.
  - Open orders, today's fills and all orders, with status changes announced to screen
    readers.
  - Replace, cancel, and a **Cancel all** kill switch in the top bar.
  - Recovery when a submit's result is unclear: the app looks the order up by its
    client ID until it knows what happened, even across restarts.
- **Shorts.** Every SELL is checked against live positions and open orders. A sell that
  would open a short is split into its closing and opening parts; easy-to-borrow short
  selling is allowed.
- **Omni AI.** ClearStreet's own AI chat, with order, chart and screener prefill.
- **Updates.** On desktop, a signed in-app updater (one quiet check at launch; installing
  always asks). On Android, the app checks for a newer release and opens the Releases page
  for manual APK installation (same signing key, data kept).

**Guided mode** (the novice redesign, N0–N6):

- **A plan first.** A few questions about you, then a plan (core funds, limits per
  position, cash) that you edit and accept. "Plan health" on **Today** says what needs
  attention: drift, a position over its limit, big moves, earnings soon.
- **Practice money.** A local paper-trading account with real ClearStreet prices. New
  installs start in Guided + Practice; existing installs start in Pro. Switching to real
  money always asks in a native dialog.
- **A guided trade.** Six steps: what, why (your reason), how much, how, coach check,
  review and confirm. Trading rules are enforced in Rust: a 10% position limit that needs
  your acknowledgment, a 35% hard ceiling, a 30-second cool-off above 20%, and warnings
  for chasing a spike, selling after a drop, wash sales and day trades. Real orders still
  go through the same preview → native confirm → submit path.
- **Journal.** Every trade records your reason, the checks shown at the time and what
  happened next.
- **The coach (optional, Claude API).** Off until you add your own Anthropic key and
  accept a consent screen that lists exactly what is sent. It explains terms and
  companies, writes a note on each trade's checks, a daily brief, a monthly review of your
  habits and "Revisit why you bought it"; turns words into a screener or an alert; drafts
  a plan; and proposes rebalancing orders that you preview and confirm yourself. It never
  places an order. A monthly spend cap ($1–$100, default $10), a live spend meter, and a
  filter that removes buy/sell instructions and over-certain claims.
- **Learn.** Eight short lessons with quizzes, linked from glossary words and checks, and
  a "graduate to real money" checklist (a suggestion, never a gate).

---

## Project status

Current release: **v0.3.0** (see [`CHANGELOG.md`](CHANGELOG.md)).

| Phase | Scope                                                                                              | Status                                                                                |
| ----- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| 0     | Scaffold, mock servers, key storage, CI                                                            | Done                                                                                  |
| 1     | Real connection, read-only dashboard, pollers                                                      | Done                                                                                  |
| 2     | Instruments, quotes, option chains, watchlists, chart window                                       | Done                                                                                  |
| 3     | Orders: validation, preview, native confirm, submit, reconciliation, lists, ticket, replace/cancel | Done; hand-run live checks pending ([checklist](docs/notes/phase3-live-checklist.md)) |
| 4     | Omni AI                                                                                            | Done                                                                                  |
| 5     | Screeners and alerts                                                                               | Done                                                                                  |
| 6     | Research, easy-to-borrow shorting, option instructions                                             | Done                                                                                  |
| 7     | Polish: updater, onboarding (OS code signing deferred)                                             | Done (v0.1.0–0.1.2 released)                                                          |
| 8     | Plan completion                                                                                    | Done                                                                                  |

The novice redesign (N0–N6, released in v0.2.0, followed by v0.2.1–0.2.3 for the Apache 2.0
/ Maetek Technologies move, new logo and screener upgrades) adds Guided mode, Practice
paper trading, the coach and Learn:

| Phase | Scope                                                                                         | Status |
| ----- | --------------------------------------------------------------------------------------------- | ------ |
| N0–N1 | Docs & Guided mode foundations: mode switch, plan, plan health, Today                         | Done   |
| N2    | Practice: paper trading engine, Practice screen                                               | Done   |
| N3    | Guided trade, trading rules and journal                                                       | Done   |
| N4    | Coach engine: Anthropic client, consent, key, tools, spend cap, explain term, company card    | Done   |
| N5    | Coach everywhere: pre-trade review + golden set, daily brief, NL search, NL alerts, rebalance | Done   |
| N6    | Learn and review: lessons, monthly review, graduation checklist, pre-share review             | Done   |

Android (A0–A5, released in v0.3.0; full plan in [`docs/ANDROID_PLAN.md`](docs/ANDROID_PLAN.md)):

| Phase | Scope                                                                                                 | Status                       |
| ----- | ----------------------------------------------------------------------------------------------------- | ---------------------------- |
| A0    | Android build, Keystore, CA roots, `ChartActivity`, S-3 focus/biometric/PIN, S-4 dialog, CI debug APK | Done                         |
| A1    | Phone shell: bottom bar + More sheet, top bar sheets, tables as cards, 48 px touch & Back handling    | Done                         |
| A2    | Pro mode screens laid out for phone                                                                   | Done                         |
| A3    | Background `:watch` price-alert foreground service, notification permission and honest status         | Done                         |
| A4    | Release APK signing, manual update notice, A4-03 live check on Pixel (Android 17)                     | Done (live check 2026-12-21) |
| A5    | Guided mode, Practice, Journal, Learn and Coach on phone                                              | Done                         |

The full task list, with acceptance criteria for each task, is in
[`docs/TASKS.md`](docs/TASKS.md) (and [`docs/ANDROID_PLAN.md`](docs/ANDROID_PLAN.md) for
Android).

---

## Architecture

```
┌──────────────────────────────────────────────────────────────┐
│  FRONTEND  (React + TS, main Tauri webview)                   │
│  Pro: dashboards, ticket, chains · Guided: plan, trade, coach  │
│  Desktop shell & <768 px phone shell · Zustand · Query         │
│  Calls the core ONLY via allow-listed Tauri commands           │
└───────────────▲───────────────────────────────┬──────────────┘
                │  invoke() / listen()            │  Tauri events
┌───────────────┴───────────────────────────────▼──────────────┐
│  TAURI CORE  (Rust)                                           │
│  - #[tauri::command] handlers (thin: validate → service → map) │
│  - clearstreet::client  (reqwest; envelope; safe retries)      │
│  - keystore: OS keychain / Linux encrypted / Android Keystore  │
│  - pollers → Tauri events (+ Android :watch alert service)     │
│  - safety/: preview → NATIVE confirm dialog → submit           │
│  - coach/: Claude API, read-only tools, consent, spend cap     │
│  - SQLite: audit, plan, practice ledger, journal, coach usage  │
└───────────────▲───────────────────────────────┬──────────────┘
                │  HTTPS (REST only)              │
┌───────────────┴───────────────────────────────▼──────────────┐
│  ClearStreet API  (or the local mock stack in dev builds)      │
│  Anthropic API    (coach only, user's own key, after consent)  │
└──────────────────────────────────────────────────────────────┘

        ┌───────────────────────────────────────────────────┐
        │  CHART (separate window / Android ChartActivity)  │
        │  TradingView widget · no Tauri permissions        │
        │  CSP allows TradingView domains only              │
        └───────────────────────────────────────────────────┘
```

Key ideas:

- **The API key never leaves Rust.** No command returns it, no event carries it, and the
  `Authorization` header is redacted from every log line.
- **The webview is not trusted to place orders.** Even a compromised UI can't submit:
  the Rust core requires a fresh preview token, the live trading switch, and a click on
  the confirm button of a native dialog that the webview can't draw or skip.
- **One code path for money.** Order-submitting, replacing, cancelling and option
  instruction endpoints are only reachable from `src-tauri/src/safety/` (its private
  `trading.rs`), through a `TradingGuard` that nothing else can construct.
- **The coach explains; it never acts.** Nothing under `coach/` can reach `safety::` or the
  trading client (a test checks this). Its tools are read-only, its suggestions become
  ordinary drafts that you preview and confirm, and the Anthropic key is stored like the
  ClearStreet key and never leaves Rust.
- **Third-party chart code is isolated.** On desktop the TradingView script runs in its own
  window served from a custom `chart://` scheme with its own CSP and no command
  permissions; on Android it runs in a separate `ChartActivity` with no permissions.

### Rust core modules (`src-tauri/src/`)

| Module                                                                              | Responsibility                                                                                                                                                               |
| ----------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clearstreet/`                                                                      | HTTP client (`reqwest` + rustls), response envelope, pagination, typed models, rate limiter, retry rules (GETs only), the `ClearStreetApi` trait used by tests               |
| `commands/`                                                                         | Thin `#[tauri::command]` wrappers, one file per area                                                                                                                         |
| `safety/`                                                                           | Everything that can move money: live trading switch, biometric/PIN check, native dialogs, preview token store, submit, replace, cancel, cancel all, audit rows, `trading.rs` |
| `orders/`                                                                           | Order drafts, V-rule validation, short detection and splitting, reconciliation of unknown outcomes, order summaries                                                          |
| `pollers/`                                                                          | Poller hub and scheduler; accounts, market clock, snapshot quotes, orders, Omni                                                                                              |
| `guided/`                                                                           | Guided mode: profile, plan, plan health, trading rules (N-rules), the guided trade and journal                                                                               |
| `paper/`                                                                            | Practice money: a local paper-trading engine filled from real ClearStreet prices                                                                                             |
| `coach/`                                                                            | The Claude coach: API client (streaming), consent, key, read-only tools, routes, spend cap, cache, advice filter                                                             |
| `learn.rs`, `mode.rs`                                                               | Glossary, lessons, graduation checklist; Guided/Pro and practice/real switching                                                                                              |
| `omni/`, `research.rs`, `alerts.rs`, `logos.rs`                                     | Omni AI, research, client-side alerts, Rust-proxied company logos                                                                                                            |
| `alert_watch.rs`, `background_watch.rs`, `screens.rs`                               | Android background `:watch` price-alert foreground service and activity/focus tracking (S-3)                                                                                 |
| `expiry.rs`, `exposure.rs`, `history.rs`, `option_chain.rs`, `economic_calendar.rs` | Option expiry reminders, portfolio exposure, history series, option chains, economic calendar                                                                                |
| `keystore/`                                                                         | OS keychain (desktop), Android Keystore (`android-native-keyring-store`), and Linux passphrase-encrypted fallback (Argon2id + XChaCha20-Poly1305)                            |
| `session.rs`, `state.rs`                                                            | Connection state machine (connect, lock/unlock, 401/expiry handling, key replacement) and shared app state                                                                   |
| `db.rs` + `migrations/`                                                             | Bundled SQLite (migrations 0001–0008): audit log, unknown-outcome orders, plan, practice ledger, journal, coach usage and cache, lesson progress                             |
| `chart.rs`                                                                          | Serves the isolated TradingView chart page (`chart://` on desktop, `ChartActivity` on Android) and maps symbols to TradingView exchanges                                     |
| `updater.rs`, `tray.rs`                                                             | Desktop signed in-app updates (and Android `latest.json` version check); desktop tray icon                                                                                   |
| `http.rs`, `settings.rs`, `logging.rs`, `config.rs`, `error.rs`                     | Shared TLS/HTTP setup (Mozilla CA roots on Android), settings, redacting logs, fixed per-profile base URL, `AppError`                                                        |

### Frontend (`src/`)

| Path                                                                                                                                          | Contents                                                                                                                                     |
| --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `features/connect/`, `features/onboarding/`, `features/shell/`                                                                                | Connect and unlock; safety tour; desktop and phone shells (top bar, side/bottom nav, More & status sheets, live switch, banners, status bar) |
| `features/dashboard/`, `markets/`, `market/`, `research/`, `options/`, `watchlists/`, `screener/`, `alerts/`, `orders/`, `omni/`, `settings/` | Pro screens                                                                                                                                  |
| `features/welcome/`, `plan/`, `today/`, `trade/`, `holdings/`, `discover/`, `practice/`, `journal/`, `learn/`                                 | Guided screens                                                                                                                               |
| `features/coach/`                                                                                                                             | Coach dock, consent, key and settings, answers, spend meter                                                                                  |
| `components/`                                                                                                                                 | Shared UI building blocks (buttons, inputs, badges, tables/cards, sheets, callouts, `Term` glossary chips, `RichText`, …)                    |
| `lib/`                                                                                                                                        | `ipc.ts` (typed command wrappers; the only place that calls `invoke()`), `events.ts`, `format.ts`, `decimal.ts`, `types.ts`                  |
| `styles/tokens.css`                                                                                                                           | Design tokens; Tailwind is configured from these variables                                                                                   |
| `api-types/`                                                                                                                                  | Types generated from the OpenAPI spec (gitignored; see below)                                                                                |

---

## Tech stack

**Rust core**

| Crate                                                         | Used for                                                               |
| ------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `tauri` v2                                                    | Desktop and Android shell, IPC, per-window capabilities                |
| `tauri-plugin-dialog`                                         | Native confirm dialogs for live trading, orders, cancels               |
| `tauri-plugin-store`                                          | Non-secret settings                                                    |
| `tauri-plugin-notification`                                   | Desktop and Android notifications for alerts                           |
| `tauri-plugin-opener`                                         | Opens external links (news, Releases page) and logs folder from Rust   |
| `reqwest` (rustls, http2)                                     | REST client; built-in retries and redirects turned off                 |
| `tokio`                                                       | Async runtime, pollers, timers                                         |
| `serde`, `serde_json`                                         | (De)serialisation; unknown enum values map to `Other`                  |
| `rust_decimal`                                                | Every price and quantity (never floats)                                |
| `thiserror`, `anyhow`                                         | `AppError`; `anyhow` only in tests and `main`                          |
| `tracing`, `tracing-subscriber`, `tracing-appender`           | Structured logging with redaction, rolling log files                   |
| `keyring`                                                     | OS keychain (desktop only)                                             |
| `argon2`, `chacha20poly1305`, `secrecy`, `zeroize`            | Linux encrypted key file; secrets wiped from memory                    |
| `rusqlite` (bundled)                                          | Local database (audit, plan, practice, journal, coach)                 |
| `tauri-plugin-updater`, `tauri-plugin-single-instance`        | Signed updates; one running copy (desktop + `prod` feature only)       |
| `android-native-keyring-store`, `keyring-core`                | Android Keystore-backed key storage (Android only)                     |
| `webpki-root-certs`                                           | Built-in Mozilla CA roots for HTTPS (Android only)                     |
| `tauri-plugin-biometric`                                      | Fingerprint / screen-lock PIN check before live trading (Android only) |
| `uuid` (v7), `chrono`, `base64`, `rand`, `url`, `async-trait` | Client order IDs, time, JWT `exp`, misc                                |

**Frontend**

| Package                            | Used for                                                       |
| ---------------------------------- | -------------------------------------------------------------- |
| React 19 + TypeScript 6            | UI                                                             |
| Vite 8                             | Dev server and bundler                                         |
| Tailwind CSS 4                     | Styling, driven by `tokens.css`                                |
| TanStack Query 5                   | Request/response data; Tauri events write into the query cache |
| Zustand 5                          | App state (session, ticket/batch)                              |
| React Router 7                     | Routing                                                        |
| react-hook-form + zod 4            | Forms and validation (mirrors the Rust rules; Rust wins)       |
| Inter, JetBrains Mono (Fontsource) | Fonts; OSI symbols use the monospace font                      |
| Vitest + Testing Library + jsdom   | Tests                                                          |
| openapi-typescript                 | Types generated from the ClearStreet spec                      |

**Dev tooling:** pnpm 12, ESLint 10, Prettier 3, Prism (spec-driven mock), a stateful
Node mock for orders, GitHub Actions CI on Ubuntu (desktop + Android debug APK), macOS
and Windows.

---

## Safety model

The full rules, with the tests each one requires, are in
[`docs/SAFETY.md`](docs/SAFETY.md). The short version:

1. **Live trading switch.** Off at every launch and never restored from settings.
   Turning it on needs the confirm button in a native dialog (plus a fingerprint or
   screen-lock PIN check on Android, S-3); turning it off is one click or tap. It switches
   itself off on lock, key expiry, disconnect, account switch, mode switch, hiding to the
   tray, leaving the app or losing focus on Android (Home, app switcher, notification
   shade, split screen, screen lock — opening the chart keeps it on), a 401, or **any**
   key paste.
2. **Preview first.** The UI can only submit a batch that Rust previewed. The previewed
   request is stored under a **one-time token that expires after 60 seconds**, on a
   newer preview, or on any account or session change.
3. **Native confirm.** Rust shows a native OS dialog listing exactly what will be sent.
   Only the confirm button proceeds; Escape, Back, tapping outside, closing, or the safe
   button send nothing. Rust re-checks the live switch and the account after the dialog
   closes, and again right before the request leaves the app.
4. **Audit before send.** An audit row (and a record for each order) is written to
   SQLite before the request. If that write fails, nothing is sent.
5. **Exactly once.** Order mutations (`POST /orders`, `PATCH`/`DELETE` on orders,
   `POST /positions/instructions`) are **never retried**, by the app or by the HTTP
   library. If the rate limiter would make a confirmed order wait, it fails with
   "Nothing was sent" instead of going out late.
6. **Unknown outcomes.** If the network drops or the response is unclear, the orders are
   marked unknown and looked up by client ID at 0, 2, 5, 15, 30 and 60 seconds, and
   again after a restart. You can check now, dismiss, or send again (which needs a new
   preview and confirm).
7. **Validation in Rust.** Every V-rule (quantities, prices, tick sizes, strategy and
   time-in-force combinations, OTC venues, …) is enforced in Rust. The UI mirrors the
   rules for instant feedback, but Rust is authoritative.
8. **Shorts.** A SELL larger than your long position (minus shares already in open
   sells) is a short. It is split into CLOSE and OPEN legs, and the OPEN leg is checked
   against shortability, the short-sale prohibition, Rule 201 and account margin type.
   Easy-to-borrow short selling is enabled (Phase 6).
9. **Cancels are always allowed.** Cancel and Cancel all work with live trading off, so
   the kill switch is never locked out. Both still need a native confirm.

> [!NOTE]
> **Known limitation (S-4):** the Tauri dialog plugin can't choose the default button.
> On macOS, Enter picks the safe button, but Escape only works when the safe button is
> labelled "Cancel". On Linux, Enter presses whichever button has focus, and Escape/close
> maps to the second slot. On Android, dismissing the `AlertDialog` (Back or tapping
> outside) also reports the second slot, so the safe button is placed second on Linux and
> Android. Details are in `SAFETY.md` under S-4.

---

## Security model

- **Key storage:** on desktop, the JWT lives in the OS keychain via `keyring`. On Android,
  it is stored encrypted with a key held by the Android Keystore via
  `android-native-keyring-store` (with Android cloud backup and device transfer disabled).
  It is never written to plain files, frontend state or logs. On Linux without GNOME
  Keyring or KWallet, the key is stored in an encrypted file (Argon2id key derivation,
  XChaCha20-Poly1305, mode `0600`), unlocked with a passphrase that is asked for at each
  launch and never stored. Five wrong passphrases trigger a 30-second wait.
- **Capabilities:** Tauri v2 capabilities give the main window only the commands it
  needs (`src-tauri/capabilities/main.json`); the chart window (`chart.json`) and Android
  `ChartActivity` get none. The main window has a strict CSP with no remote scripts. On
  Android, HTTPS uses built-in Mozilla CA roots (`webpki-root-certs`) rather than
  user-installed phone certificates.
- **Fixed base URL:** the API host is fixed per build profile and can't be edited by the
  user: `mock` builds use `http://localhost:4011`, `prod` builds use
  `https://api.clearstreet.com`. The app never points at ClearStreet's dev host.
- **Expired or revoked keys:** a 401 stops the pollers, turns live trading off and asks
  for a new key. It is never retried.
- **The coach's key and data:** your own Anthropic API key, stored in secure storage like
  the ClearStreet key and never returned to the UI. The coach host is fixed per build
  (`https://api.anthropic.com` in prod, the local mock in mock builds). Nothing is sent
  until you accept the consent screen, which lists exactly what each request may include;
  account names and numbers are never sent, and outside text (news, your notes) is marked
  as untrusted. Chat history is kept in memory only.

---

## Real-time model (poll-and-push)

The ClearStreet API has no streaming, so Rust pollers fetch data and push it to the UI as
Tauri events. All pollers share one rate limiter and back off on errors.

| Poller       | Endpoint(s)                                | Event             | Interval                                                                        |
| ------------ | ------------------------------------------ | ----------------- | ------------------------------------------------------------------------------- |
| Quotes       | `market-data/snapshot` (≤100 ids per call) | `market-data`     | 3 s open (15 s in Android background alert watch) / 60 s closed; on-screen only |
| Portfolio    | `positions` + `balances`                   | `position-update` | 10 s open / 5 min closed                                                        |
| Orders       | open `orders` + today's `executions`       | `order-update`    | 2 s while orders are open, else 30 s                                            |
| Omni         | `/v1/omni-ai/responses/{id}`               | `omni-response`   | 1–5 s while answering (×1.5 backoff) / 60 s idle                                |
| Market clock | `/v1/clock` + `market-hours`               | `market-status`   | 1 min; sets the open/closed pace                                                |

The UI subscribes with `listen()` and writes each event into the TanStack Query cache,
keyed per account. The full command and event contract is in
[`docs/IPC.md`](docs/IPC.md).

---

## Getting started

### Prerequisites

- **Rust**: latest stable (edition 2024), with `rustfmt` and `clippy`
- **Node.js** 24 or newer
- **pnpm** 12
- **Tauri v2 system dependencies** for your OS
  ([Tauri prerequisites](https://v2.tauri.app/start/prerequisites/)). On Ubuntu/Debian:

  ```bash
  sudo apt-get install -y libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev patchelf
  ```

- **Android (optional, for building the APK):** JDK 21, Android SDK platform 37
  (`platforms;android-37.0`), `build-tools;37.0.0`, NDK `30.0.16248370` (with
  `ANDROID_HOME` and `NDK_HOME` set), and the Rust arm64 target
  (`rustup target add aarch64-linux-android`). The Android project targets `minSdk` 24
  (Android 7.0+) and `compileSdk`/`targetSdk` 37.

### The ClearStreet OpenAPI spec

The API spec (`docs/clearstreet-openapi.yaml`) is **proprietary** and is **not** in this
repository; it is gitignored. Download it from ClearStreet's developer docs and save it
at `docs/clearstreet-openapi.yaml`. It is used for:

- generating TypeScript types into `src/api-types/clearstreet.ts` (`pnpm gen:api`, which
  also runs after `pnpm install`);
- the Prism mock server (`pnpm mock`).

Without the spec, `pnpm install` still works (type generation is skipped with a
warning), and the Rust and JS test suites still run, but you can't run the mock stack.

> [!CAUTION]
> Never commit the spec, a `.env` file, or any key or token.

### Install

```bash
git clone https://github.com/Maetek-Technologies/investpro.git
cd investpro
pnpm install
```

---

## Running the app

### Against the mock (default)

```bash
pnpm mock         # terminal 1: Prism on :4010 + stateful mock on :4011
pnpm tauri dev    # terminal 2: the app, using the mock build profile
```

The mock build connects to `http://localhost:4011` and shows a "Mock build: no real
orders, sample data." banner. Its coach is a scripted fake at `http://localhost:4011/coach`
(canned answers, no Anthropic calls, no cost); any key works. Any non-empty key works against the mock (until you call
`/__mock/expire-key`). Two accounts are seeded (a margin account and a
cash account) with positions, instruments, an option chain and a watchlist.

To test the mock APK on an Android device or emulator, forward the mock port over ADB
before connecting:

```bash
adb reverse tcp:4011 tcp:4011
```

### Against production

```bash
pnpm tauri dev --features prod
```

This talks to the real ClearStreet API with your real key. Live trading still starts
off, and every order needs the native confirm, but **orders placed here are real**.

### Setting up the coach (optional)

In Guided mode, open the coach panel (or Settings → Coach), read the consent screen, and
paste an Anthropic API key from a **single workspace** (a key scoped to the whole
organization is refused). Set your monthly cap in the same place. The coach is off until
both are done, and every screen works without it.

### If port 1420 is taken

Vite's default dev port is 1420. If another project is using it, override the dev URL:

```bash
pnpm tauri dev --config '{"build":{"devUrl":"http://localhost:1440","beforeDevCommand":"pnpm dev --port 1440"}}'
```

(Add `--features prod` before `--config` for a production run.)

### Building a release bundle

Desktop:

```bash
pnpm tauri build                   # mock profile
pnpm tauri build --features prod   # production profile
```

Android (arm64 APK):

```bash
pnpm tauri android build --debug --apk --target aarch64                # mock debug APK
pnpm tauri android build --apk --target aarch64 --features prod        # production release APK
```

A production release APK is signed when `src-tauri/gen/android/keystore.properties` is
present (gitignored; otherwise the APK is unsigned and cannot be installed). Desktop OS
code signing and notarisation are not set up yet (P7-02, deferred); see
[`docs/RELEASING.md`](docs/RELEASING.md) for opening unsigned desktop builds, installing
the Android APK, and cutting a release.

---

## The mock servers

Development runs against a two-process local mock (details in
[`mock/README.md`](mock/README.md) and [`docs/TESTING.md`](docs/TESTING.md)):

1. **Prism** (`:4010`) serves deterministic examples straight from the OpenAPI spec.
2. **Stateful mock** (`:4011`, `mock/stateful.mjs`) sits in front of Prism. It serves
   seeded accounts, balances, positions, instruments, snapshots, an option chain and
   watchlists, and keeps **order state** in memory: preview, submit, list, get,
   replace, cancel, cancel all, executions and position instructions. It also serves a
   scripted coach at `/coach/v1/messages` (streaming included) in place of Anthropic.

Control endpoints let you script tricky cases:

```bash
# Make the next submit hang (the app should mark the orders unknown, then find them)
curl -s -X POST http://localhost:4011/__mock/scenario -d '{"submit":"timeout"}'

# Fill (part of) an order
curl -s -X POST http://localhost:4011/__mock/fill -d '{"client_order_id":"ip-…","quantity":"1"}'

# Reset all state
curl -s -X POST http://localhost:4011/__mock/reset
```

Submit scenarios include `timeout`, `drop` (connection dropped after the orders are
stored), `risk_reject_first` and `status_422`; there are also `rateLimit` and
position-instruction scenarios, and `/__mock/expire-key` to simulate a revoked key. See
`mock/README.md` for the full list.

---

## Testing and quality checks

| Check                | Command                                                                          |
| -------------------- | -------------------------------------------------------------------------------- |
| Rust tests           | `cd src-tauri && cargo test`                                                     |
| Rust lint            | `cd src-tauri && cargo clippy --all-targets -- -D warnings && cargo fmt --check` |
| JS tests             | `pnpm test` (Vitest; `pnpm test:watch` to watch)                                 |
| JS lint and types    | `pnpm lint && pnpm typecheck`                                                    |
| Formatting           | `pnpm format:check` (`pnpm format` to fix)                                       |
| Mock tests           | `node --test mock/`                                                              |
| Mock smoke tests     | `pnpm mock`, then `cd src-tauri && cargo test -- --ignored --test-threads=1`     |
| Regenerate API types | `pnpm gen:api`                                                                   |

- **Rust tests** use a fake `ClearStreetApi` and a local test HTTP server; timing is
  tested with paused Tokio time. The safety rules each have named tests (`s1_*` …
  `s16_*`), every row of the short-selling table is a test, and every V-rule has a
  passing and a failing case.
- **JS tests** mock `src/lib/ipc.ts` and cover conditional form fields, disabled
  choices, the preview/submit flow, order lists and formatting.
- **Coach tests** never call Anthropic: a fake client, a 45-scenario golden set
  (`cargo test coach_eval`), and an advice-language lint in `pnpm test` that scans every
  UI string, lesson and prompt for buy/sell instructions and over-certain claims. A manual
  real-model eval exists for the owner only (`docs/TESTING.md` §7.5, never in CI).
- **No test or script places live orders.** Live checks are done by hand, using the
  checklist in [`docs/notes/phase3-live-checklist.md`](docs/notes/phase3-live-checklist.md).

**CI** (`.github/workflows/ci.yml`) runs on every push and pull request on Ubuntu 22.04,
macOS and Windows. It runs Prettier, ESLint, `tsc`, Vitest and the mock tests, then
`cargo fmt --check`, clippy, `cargo test` and `cargo check --features prod`, and finally a
Tauri debug build. A separate `android (debug APK)` job on `ubuntu-24.04` builds the
arm64 mock debug APK (`pnpm tauri android build --debug --apk --target aarch64`).

---

## Repository layout

```
InvestPro/
├── CLAUDE.md                        Guide for AI coding agents (hard rules, conventions)
├── CHANGELOG.md
├── LICENSE                          Apache License 2.0
├── README.md
├── USER_GUIDE.md                    Plain-English user guide (mirrored in site/guide.html)
├── docs/
│   ├── PLAN.md                      Architecture, decisions, roadmap
│   ├── TASKS.md                     Step-by-step tasks with acceptance criteria
│   ├── IPC.md                       Tauri commands and events (the contract)
│   ├── SAFETY.md                    Order safety invariants and required tests
│   ├── UI_SPEC.md                   Design tokens, screens, exact UI strings
│   ├── DB_SCHEMA.md                 Local SQLite schema and retention
│   ├── TESTING.md                   Mock servers and test strategy
│   ├── NOVICE_REDESIGN.md           Why and how Guided mode was designed
│   ├── ANDROID_PLAN.md              Android architecture, decisions and tasks (A0–A5)
│   ├── PRO_COACH_SKILLS.md          Planned Pro coach & trading skills (planning only)
│   ├── RELEASING.md                 How to cut a release
│   ├── notes/                       Spikes, API checks, live checklists, pre-share review
│   └── clearstreet-openapi.yaml     (gitignored, proprietary)
├── mock/                            Stateful mock server, seed data, tests
├── scripts/gen-api.mjs              Generates src/api-types from the spec
├── site/                            Project website and web user guide (GitHub Pages)
├── src/                             React app (features/, components/, lib/, styles/)
└── src-tauri/                       Rust core
    ├── src/                         Modules (see Architecture)
    ├── migrations/                  SQL migrations, embedded with include_str!
    ├── resources/                   Bundled glossary, lessons, risk/Pro-check JSON, coach data
    ├── capabilities/                main.json, chart.json
    ├── gen/android/                 Android Gradle project (AppActivity, ChartActivity, AlertService)
    ├── tauri.conf.json
    └── tauri.release.conf.json      Release override enabling desktop updater artifacts
```

---

## Documentation

| If you're working on…                        | Read                                                                     |
| -------------------------------------------- | ------------------------------------------------------------------------ |
| Using the app                                | [`USER_GUIDE.md`](USER_GUIDE.md)                                         |
| Anything                                     | [`CLAUDE.md`](CLAUDE.md), then [`docs/PLAN.md`](docs/PLAN.md) §1–§5      |
| A specific task                              | [`docs/TASKS.md`](docs/TASKS.md)                                         |
| Rust ↔ UI calls and events                   | [`docs/IPC.md`](docs/IPC.md) (never invent a command)                    |
| Orders, shorts, cancels, option instructions | [`docs/SAFETY.md`](docs/SAFETY.md)                                       |
| Guided mode, practice and the coach          | [`docs/NOVICE_REDESIGN.md`](docs/NOVICE_REDESIGN.md), `SAFETY.md` §9     |
| Android app and background alerts            | [`docs/ANDROID_PLAN.md`](docs/ANDROID_PLAN.md)                           |
| Planned Pro coach and trading skills         | [`docs/PRO_COACH_SKILLS.md`](docs/PRO_COACH_SKILLS.md) (planning only)   |
| Cutting a release                            | [`docs/RELEASING.md`](docs/RELEASING.md)                                 |
| Screens, styling, components, copy           | [`docs/UI_SPEC.md`](docs/UI_SPEC.md)                                     |
| Local storage                                | [`docs/DB_SCHEMA.md`](docs/DB_SCHEMA.md)                                 |
| Tests and the mock                           | [`docs/TESTING.md`](docs/TESTING.md), [`mock/README.md`](mock/README.md) |
| API field names and shapes                   | `docs/clearstreet-openapi.yaml` (the source of truth)                    |

---

## Conventions

**Hard rules** (from [`CLAUDE.md`](CLAUDE.md)):

1. Never commit the OpenAPI spec, a `.env`, a key or a token.
2. The API key never leaves Rust and is never logged.
3. Money and quantities are never floats: `rust_decimal::Decimal` in Rust, `string` in
   TypeScript. No `parseFloat`/`Number()` on a price or quantity, not even to compare.
4. Order-changing endpoints are only called from `src-tauri/src/safety/`.
5. Order mutations are never retried automatically.
6. Option (OSI) symbols are never trimmed or reformatted; show them in a monospace font
   with `white-space: pre`.
7. The base URL is fixed per build profile; never point the app at ClearStreet's dev
   host.
8. No live orders from tests or scripts.
9. No new dependencies without discussion.

**Rust:** one `AppError` enum (`thiserror`); thin commands over plain, testable service
functions; the ClearStreet client behind a trait; never block the async runtime; serde
`snake_case` with an `Other` variant for unknown enum values; no `unwrap()`/`expect()`
outside tests unless the value is provably present (with a comment).

**TypeScript / React:** function components and hooks; Zustand for app state, TanStack
Query for server data; all IPC through `src/lib/ipc.ts`; react-hook-form + zod; Tailwind
from `tokens.css` (no raw hex); no `any` and no `@ts-ignore`; real buttons and labelled
inputs, visible focus rings, everything keyboard reachable.

**Naming:** Tauri command names are `snake_case` and event names are `kebab-case`,
exactly as in `IPC.md`. Component files are `PascalCase.tsx`; other files are
`camelCase.ts`.

---

## Contributing (and working with AI agents)

This is a solo hobby project, largely built with AI coding agents working task by task
from `docs/TASKS.md`. If you (or an agent) work on it:

- Read `CLAUDE.md` and the doc for your area first.
- Do one task at a time and meet its acceptance criteria.
- Before you call it done, all of these must pass: `cargo test`,
  `cargo clippy --all-targets -- -D warnings`, `cargo fmt --check`, `pnpm test`,
  `pnpm lint`, `pnpm typecheck`.
- Anything in `SAFETY.md` needs the exact tests listed there.
- If a doc and the spec disagree, the spec wins for API shapes; if two docs disagree,
  stop and ask.
- Open a pull request against `main`. Changes are merged only after the owner's review.

---

## Roadmap

Phases 0–8 (v0.1.0–0.1.2), the novice redesign (N0–N6 in v0.2.0, plus v0.2.1–0.2.3), and
Android (A0–A5 in v0.3.0, including the A4-03 live check on Pixel / Android 17 completed
2026-12-21) are done (see [Project status](#project-status)). Still open or planned:

- Desktop OS code signing and notarisation (P7-02).
- Desktop hand-run live checks for orders ([checklist](docs/notes/phase3-live-checklist.md)).
- The manual real-model coach eval and the pre-share review
  ([`docs/notes/pre-share-review.md`](docs/notes/pre-share-review.md)) before a build is
  shared with anyone, and the choice of cheaper models for some coach routes (OQ-1).
- Pro coach with trading-skill knowledge ([`docs/PRO_COACH_SKILLS.md`](docs/PRO_COACH_SKILLS.md),
  planning only — bringing the Claude coach to Pro mode with ported risk, budget,
  rebalance and tax checks).

Out of scope for v1: private markets and locate requests.

---

## License

Copyright 2026 Maetek Technologies. Licensed under the [Apache License, Version 2.0](LICENSE).

InvestPro is provided "as is", without warranties or conditions of any kind (see sections
7 and 8 of the license). It is not financial advice, and neither is anything the coach
says. You are responsible for every order you place with it and for any losses.

The license covers this repository's own code and docs only. The ClearStreet OpenAPI
specification is ClearStreet's proprietary material; it is not included and not covered
by this license.
TradingView is a trademark of TradingView, Inc.; its widget is used under TradingView's
terms with its attribution kept.

InvestPro is not affiliated with or endorsed by ClearStreet or Anthropic.

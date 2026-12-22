# InvestPro for Android: plan

Status: **complete; released in 0.3.0** (Pixel Android 17 live check A4-03 completed 2026-12-21).

Same repo, same Rust core, same React app. The Android project is
`src-tauri/gen/android/` (generated once by `tauri android init`, then edited by hand and
committed). Task format and Definition of Done: as in `TASKS.md` and `CLAUDE.md`.

## 1. Decisions (user, 2026-12-18)

| ID | Decision |
|---|---|
| D-A1 | **Pro mode first**, then Guided mode. |
| D-A2 | **Alerts notify in the background**, through a foreground service (§4). |
| D-A3 | Distributed as a **signed APK** on GitHub Releases, not Google Play. |
| D-A4 | New Android-only crates approved: `android-native-keyring-store`, `keyring-core`, `webpki-root-certs`; `tauri-plugin-biometric` for D-A7 (2026-12-20). |
| D-A5 | The phone app shows the **Pro check at first run** until Guided mode is built (A5). Ended by D-A11. |
| D-A6 | Opening the **chart does not turn live trading off**. Leaving the app still does. |
| D-A9 | The **app switcher, notification shade and split screen count as leaving** (focus leaves the app), and the switcher card is blanked (2026-12-20, SAFETY S-3). |
| D-A10 | **All testing is on the emulator until release** (2026-12-20). Every "checked on a device" below means the emulator until then; the real-phone pass happens once, at release (A4-03). |
| D-A7 | Turning on live trading needs a **fingerprint or PIN**. |
| D-A8 | Turning on Pro mode needs **no accepted plan** on Android; the Pro check and the dialog stay (2026-12-18, SAFETY N-8). Reversed by D-A11. |
| D-A11 | With Guided built (A5-01), the phone works **as the desktop**: the first run is Welcome → profile → plan in Guided practice, and the first Pro unlock needs an accepted plan as well as the check and the dialog (2026-12-21, SAFETY N-8). |

Open questions are in §6.

## 2. What is different on Android

| Area | Desktop | Android |
|---|---|---|
| API keys | OS keychain | Same entries, encrypted with a key held by the Android Keystore (`keystore/keychain.rs`) |
| HTTPS certificates | The OS verifier | Mozilla's CA roots built into the app (`http.rs`). Certificates the user installs on the phone are not trusted. New roots arrive with app updates |
| Confirm dialog | Safe button first (Windows, macOS) | Safe button **second**: Back or a tap outside reports the second button (`safety/dialog.rs`) |
| Leaving the app | Tray mode, or the window closes | Live trading goes off when the app is paused or focus leaves it (switcher, shade, split screen); the pollers also pause once no InvestPro screen is visible (`screens.rs`, `AppActivity.kt`) |
| Tray, single instance, updater | Yes | None. A newer release is announced (A4-02); the user installs its APK from the release page |
| Chart | Second window | Second screen, `ChartActivity`, with no permissions |
| Backups | n/a | Turned off: no cloud backup or device transfer of the database or keys |

Order safety stays in Rust and is shared. Nothing in `SAFETY.md` is relaxed for Android.

## 3. Tasks

### A0: Foundation

#### A0-01 Core compiles for Android
- **Files**: `Cargo.toml`, `http.rs`, `keystore/`, `tray.rs`, `lib.rs`, `chart.rs`,
  `updater.rs`, `commands/{app,updates}.rs`, `gen/android/`
- **Done when**: `cargo check --lib --target aarch64-linux-android` passes for the mock and
  prod builds with no warnings; desktop tests, clippy and fmt still pass.

#### A0-02 Dialog and live-trading safety
- **Files**: `safety/dialog.rs`, `safety/submit.rs`, `tray.rs`, `SAFETY.md`
- **Done when**: `s4_dismissing_never_confirms_where_it_reports_the_second_button` and
  `s4_app_suspended_during_dialog_sends_nothing` pass.

#### A0-03 Debug APK
- **Depends on**: A0-01
- **Done when**: `pnpm tauri android build --debug --apk --target aarch64` produces an APK.

#### A0-04 First run on a device
- **Depends on**: A0-03
- **Steps**: install the mock build; reach the PC's mock server with
  `adb reverse tcp:4011 tcp:4011`.
- **Done when**, on a real phone: the app starts; a key survives a restart and is gone after
  "Forget key"; an HTTPS request succeeds and a bad certificate is refused; the chart opens,
  can't call any command, and Back returns to the app; logs contain no key.

#### A0-05 Confirm dialog on a device (blocks every prod build)
- **Depends on**: A0-04
- **Done when**, against the mock, for submit, replace, cancel, cancel all, option
  instruction and "Turn on live trading?": Back, a tap outside, Home, screen lock and
  rotation all send nothing, and the app can still be used afterwards. Killing the app while
  a request is in flight leaves the order **unknown** and it is reconciled at next start.

#### A0-07 Chart keeps live trading on (D-A6, D-A9)
- **Status**: done — built, unit-tested, checked on the emulator (2026-12-20), and verified
  on the Pixel in A4-03 (2026-12-21). Tauri doesn't forward `onStart`/`onStop` or say which screen paused,
  so `AppActivity` reports them to `screens.rs`. **Every new activity must extend it.**
- **Files**: `screens.rs`, `lib.rs`, `Screens.kt`, `AppActivity.kt`, `SAFETY.md` S-3
- **Rule**: live trading goes off when a screen pauses, stops being the top screen, or its
  focus goes to no window of the app (checked twice, 250 ms apart), or when no screen is
  started any more. Exempt: a screen opening one of ours (2 s grace after
  `startActivity`) or closing on top of one (`isFinishing && !isTaskRoot`), and focus
  moving to a window of ours (dialogs, select/date pickers, the chart). On Android 10+
  the app switcher and the shade neither pause nor stop the app; only focus shows it.
- **Done when**: a test covers each of those moves, and they are checked on a device.

#### A0-08 Fingerprint or PIN for live trading (D-A7)
- **Depends on**: A0-05
- **Steps**: checked from Rust, after the native "Turn on live trading?" dialog and before
  the switch goes on. The prompt is a system window, so today it would count as leaving
  (A0-07) and cancel the turn-on: exempt it there, and only it.
- **Status**: done (2026-12-20; approved in D-A4). `safety/user_check.rs` with
  `tauri-plugin-biometric` 2.5 (device credential allowed), exempted from A0-07's
  focus/pause rule while open; the plugin's `BiometricActivity` is translucent, so our
  screen is paused, never stopped. Tests `a0_08_*`. On the emulator: no screen lock →
  refused with the message; PIN 1234 → on; Back, wrong PIN then Back, and Home during the
  prompt → still off; afterwards the app switcher still turns it off. Failed, cancelled or
  unavailable = live trading stays off. A phone with no screen lock can't turn it on. The
  check itself must not trip A0-07 (older Android versions may show the PIN on a separate
  system screen, which stops ours).
- **Done when**: a test shows each non-success result leaves it off; checked on a device.

#### A0-06 CI
- **Depends on**: A0-03
- **Files**: `.github/workflows/ci.yml`
- **Done when**: every PR builds the debug APK (mock) on Ubuntu.

### A1: Phone shell

#### A1-01 Layout switch and bottom navigation
- **Files**: `features/shell/*`, `UI_SPEC.md` (new section)
- **Steps**: below 768 px wide, replace the side nav with a bottom bar: **Portfolio, Orders,
  Markets, Watchlists, More**. More lists Screeners, Options, Research, Alerts, Settings.
  Respect the status bar, gesture bar and on-screen keyboard.
- **Done when**: every Pro route is reachable by touch at 360 px with no sideways page
  scroll; desktop is unchanged.

#### A1-02 Phone top bar
- **Done when**: the live-trading switch and **Cancel all** are always visible on every
  screen; search opens full screen; account, mode and market status are one tap away.

#### A1-03 Tables as cards
- **Files**: `components/DataTable.tsx` and its users
- **Steps**: a phone layout for `DataTable`: each row is a card; columns say whether they are
  the title, a main value, or behind "More".
- **Done when**: no table needs sideways scrolling at 360 px, except the option chain.
  Padded OSI symbols are still shown in full (CLAUDE.md rule 6).

#### A1-04 Touch
- **Done when**: touch targets are at least 48 px; nothing needs hover or a keyboard;
  price and quantity fields open the decimal keypad and still hold strings; Back closes the
  open sheet, then goes back, then leaves the app.

### A2: Pro mode on the phone

Each task: usable at 360 px, existing tests pass, new layout tests, checked on a device.

| Task | Screens |
|---|---|
| A2-01 | Connect and key entry, Pro check at first run (D-A5), Settings (no tray, updater or logs-folder rows) |
| A2-02 | Portfolio, positions, exposure, history chart |
| A2-03 | Order ticket: all types, strategies, the short-sale callout, validation |
| A2-04 | Batch, preview and submit; open orders; replace; cancel; unknown orders |
| A2-05 | Markets, instrument page, watchlists |
| A2-06 | Screeners: filters in a sheet, results as cards |
| A2-07 | Options: positions, chain (calls or puts, scrolls sideways with strikes fixed), instructions |
| A2-08 | Research |
| A2-09 | Omni as a full screen |

### A3: Background alerts (§4)

#### A3-01 Foreground service
- **Files**: `gen/android/.../AlertService.kt`, `AlertWatch.kt`, manifest,
  `src-tauri/src/alert_watch.rs`, `alerts.rs`, `pollers/`
- **Done when**: with "Watch alerts in the background" on, an alert fires with the app off
  screen and the phone locked; live trading stays off; only the instruments with alerts are
  polled; Stop in the notification stops it.

#### A3-02 Permission and honest status
- **Done when**: notification permission is asked for when the user first turns alerts on,
  not at launch; if it is refused or Android stops the service, the Alerts screen says
  alerts are not being watched.

#### A3-03 Watching after the app is closed (user decision 2026-12-20)
- **Files**: `src-tauri/src/alert_watch.rs`, `background_watch.rs`, `AlertService.kt`
  (own `:watch` process), `AlertWatch.kt`, `BackgroundWatch.kt`, `AlertWatchPlugin.kt`
- **Done when**: with watching on, closing InvestPro (recent apps, or Back on the first
  screen) keeps price alerts watched and firing; Stop works with the app closed; opening the
  app takes over with no double checking. The closed-app watcher can't trade.

### A4: Release

#### A4-01 Signing
- **Steps**: the **user** creates and backs up the release keystore. It is never committed;
  CI gets it from repo secrets. Losing it means users must uninstall before updating.
- **Done when**: the release workflow adds a signed prod APK to the **draft** release.

#### A4-02 New-version notice
- **Done when**: the app says a newer release exists and opens its page; it installs nothing.

#### A4-03 Live checklist
- **Includes** the real-phone pass deferred by D-A10: A0-04, A0-05, A0-07 and A0-08 on a
  phone, before the user's live checklist.
- **Read**: `docs/notes/phase3-live-checklist.md`
- **Done when**: A0-05 passes on the release build and the **user** has run the checklist by
  hand with small orders.
- **Status**: done (2026-12-21). The user installed the published 0.3.0 release APK on
  their Pixel (Android 17) and reported that everything works.

### A5: Guided mode

| Task | Screens |
|---|---|
| A5-01 | Guided navigation, Welcome, profile and plan |
| A5-02 | Today, Discover, Holdings |
| A5-03 | Trade and Review |
| A5-04 | Practice |
| A5-05 | Journal, Learn |
| A5-06 | Coach as a full screen, consent and key |

Since A5-01 the first run on the phone is the desktop's (D-A11): Welcome, profile, plan, money, in Guided practice. Before that it went to the Pro check (D-A5).

## 4. Background alerts

ClearStreet has no alerts or push messages, so the app has to keep checking prices itself.
Android suspends an app that is off screen, so the checks need a **foreground service**: the
app keeps running while a permanent "Watching alerts" notification is shown. This is the
phone version of tray mode.

- Off by default; the user turns it on.
- It only reads quotes for instruments with alerts. Live trading is off while it runs.
- It uses battery and data, and some phone makers still stop such services. The app has to
  say when alerts are not being watched, and never imply they are.
- A server that sends push messages was rejected: it would have to hold the API key
  (CLAUDE.md rule 2).

## 5. Risks

| Risk | Plan |
|---|---|
| A dismissed dialog counts as a confirm | Fixed in code, tested; checked on a device in A0-05. Re-check after every `tauri-plugin-dialog` update |
| The dialog is destroyed (rotation, Android reclaims the app) and never answers | A0-05. No answer must send nothing and must not block the next order |
| The chart screen can't open on older Android versions | Decided (Q-A4): `minSdk = 24` (Android 7.0), `compileSdk`/`targetSdk = 37` |
| TradingView pages misbehave in the phone's web view | A0-04 |
| Accidental taps on small screens | 48 px targets; the native dialog stays on every order action |

## 6. Open questions

| ID | Question | Decision |
|---|---|---|
| Q-A4 | Lowest Android version? | **Decided:** `minSdk = 24` (Android 7.0); `compileSdk` / `targetSdk = 37` |

## 7. Status (2026-12-21, merged to `main` in #32; released in 0.3.0)

*Note: the entries below are a chronological build log written as each task landed; later entries supersede earlier "open" or "left for later" notes.*

- A0-01, A0-02: done in code; type-check, clippy and tests pass.
- A0-03: the first APK packaged, but without `assets/tauri.conf.json`, which the notification
  plugin reads when it loads. Don't install it; the rebuilt one has the file.
- A0-07: built and unit-tested. On the emulator (Pixel 8, Android 37, mock), live trading
  went **off** for: Home, screen lock, app switcher, notification shade (from the main
  screen or the chart), and the app switcher opened over the "Send 1 order" dialog (Send
  was then refused, nothing sent). It **stayed on** for: opening the chart and Back (3× in
  a row), 8 select picks, the date-and-time picker, and a submit through the confirm dialog
  (accepted by the mock). After Home the switcher card is blank. Real-phone check at release (D-A10).
  The phone report "live still on after Home" was most likely the switcher card, which
  showed a stale LIVE ON; Rust had turned it off.
- A1-01, A1-02: built, with tests (`PhoneShell.test.tsx`), and looked at in Chrome at 360 px
  with fake data. Open: device check; small buttons inside pages (A1-04).
- A1-03: built. Tables are cards (UI_SPEC §7.1); order lines wrap (`OrderLine`) so the price
  is never cut off. Looked at in Chrome with sample positions and orders. Not looked at with
  data: batch preview, Replace, option chain, instrument page, screener results, watchlists.
- A1-04: done, checked on the emulator. Back closes the open sheet or modal, then goes back
  a page, then leaves the app (Tauri's `onBackButtonPress` is registered only while a modal
  is open). An audit of every Pro screen and sheet with DevTools finds no tap target under
  48 x 48 px. Price and quantity fields open the decimal keypad. Disabled-reason tooltips
  that mattered (Replace, Cancel pending, Extended hours) are written out on the phone.
  Left for later: Guided screens (A5). (The bottom bar above the keyboard was fixed in A2-03.)
- The Alerts screen still describes tray mode on the phone (A3).
- A0-08: done (see the task).
- A0-06: done locally. `ci.yml` has an `android` job (Ubuntu 24.04, JDK 21, SDK platform
  37.0, build tools 37.0.0, NDK 30.0.16248370) that builds the mock debug APK on every push
  and PR; the APK is not uploaded (about 360 MB). A clean clone builds it locally; not
  yet seen running on GitHub.
- A3-01: done. "Watch price alerts in the background" (the `trayMode` setting) runs
  `AlertService` (foreground service, type `specialUse`, partial wake lock). On the
  emulator against the mock: an AAPL alert fired with the app off screen and the phone
  locked; off screen only the alert instrument's snapshot and the clock were requested (no
  orders, positions, balances or Omni; a logging proxy showed it); Stop in the notification
  stopped it and saved the setting off; the webview can't call the plugin. Removing the app
  from recents ends the app (Tauri exits the process); since A3-03 the service lives in its
  own process and keeps watching (see A3-03). Not seen on
  the emulator: Android stopping the service on its own (the shell can't), so `stopped` and
  the restart on return are covered by tests only.
- A3-02: done. Notification permission is asked for when "Watch price alerts in the
  background" is turned on and when an alert is saved while never asked; never at launch.
  Without it the service isn't run and the Alerts screen says price alerts are not being
  watched, with an "Open notification settings" button; the permission is re-read each time
  the app comes back. On the emulator: no question at launch; turning watching on asked;
  Don't allow → `no_notifications`, no service; on again → asked again → Allow → watching;
  notifications turned off in Android settings (Android kills the app) → on return `denied`,
  no service; turned back on from the button → on return watching again; the first saved
  alert asked once, a second save didn't. Tauri's permission check reports "never asked"
  after a revoke, so the plugin reads `areNotificationsEnabled()` and keeps its own "asked"
  flag.
- Background quote rate (user decision 2026-12-20): off screen with watching on, alert
  quotes are polled every 15 s while the market is open (60 s closed), not every 3 s. On the
  emulator a logging proxy showed one AAPL snapshot every 15 s off screen, then a full poll
  at once on return and every 3 s after.
- A3-03: done (user decision 2026-12-20: swipe-away must not stop watching). The service
  runs in its own `:watch` process; when the app's process ends it runs an alerts-only
  watcher there (`background_watch.rs`; no session, every order request refused) until the
  app binds again. On the emulator against the mock (a logging proxy): swiped away from
  recents → the app's process died, `:watch` kept polling market hours once a minute and
  the AAPL quote every 15 s; AAPL to 410.00 → "InvestPro alert: AAPL is at 410.00, above
  400.00." posted with the app closed; reopened → the watcher's polls stopped, the app's
  resumed. Stop tapped with the app closed → service and notification gone, setting off at
  the next start; Stop with the app in the background → off at once. Back on the first
  screen → the watcher took over the same way. The saved key is read in `:watch` through
  the key store's own context setup (`io.crates.keyring.Keyring`); no new dependency (JNI
  types come from Tauri's `tao` re-export).
- A4-01: keystore and secrets set (2026-12-21); the signing works. `app/build.gradle.kts` signs release
  builds when the gitignored `keystore.properties` exists; `release.yml` has an `android`
  job (after the desktop builds) that writes it from secrets `ANDROID_KEY_BASE64`,
  `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`, builds the prod APK (arm64), checks the
  signature and adds `InvestPro_X.Y.Z_android-arm64.apk` to the draft. Checked locally
  with a throwaway key: signed prod release APK, 21 MB, versionCode 2003 / 0.2.3, minSdk
  24; R8 kept every class and native method Rust calls by name. On GitHub, a manual
  "Android signing check" run (no release touched) built and signed the prod APK (21 MB,
  APK Signature Scheme v2, certificate O=Maetek Technologies, SHA-256 `d03e5dd7…32f79f`).
  Not yet run: the upload into a real draft (next version bump). Steps for the user: `docs/RELEASING.md` § "One-time setup: the Android release keystore".
- A5-06: done. The coach on the phone against the mock: Journal's "Set up the coach" →
  consent at 360 px (the key box above the keyboard) → on; the dock full screen from More,
  a question and its answer, feedback, "Set an alert" with a suggested alert, a lesson's
  "Ask the coach" (opens at the box, asks nothing), Settings → Coach (Replace key, Models).
  Phone wording: the key hint "stored on this phone, encrypted with a key that Android
  keeps", feedback "Saved on this phone only.", "Your alerts" the background-watching line
  instead of tray mode, and the native Pro dialog "…with one tap." (checked, then "Stay in
  Guided"). Fixed for the phone: with the keyboard up the dock's conversation had one
  clipped line (chips and the lines under the box now hide while typing); thumbs,
  suggestion chips and the Models toggle are 48 px; Models is one column (names were cut).
  Fixed everywhere: a new page opened at the old page's scroll position (a lesson from the
  bottom of the list started past its title); it now starts at the top and Back returns to
  where you were. Not checked: a Monthly review (needs trades in a finished month) and
  "From the lesson" under an answer (the fake coach cites no lesson). Left alone: Rust's
  rare key-store errors still say "system keychain".
- A5-05: done. Journal at 360 px: the All/Practice/Real filter, "Add a note" (the box
  stays above the keyboard; the note saved), a trade entry opened with its checks,
  figures and "What happened next?". Learn: the lesson list, a lesson, its quiz (a wrong
  answer marked "Needs another look.", then "Lesson done." and the Done mark in the list).
  No sideways scroll. Fixed for the phone only: each lesson link covers its whole row,
  quiz answers are 48 px rows whose label fills the row, and "All lessons" is a 48 px
  target. Coach parts (Monthly review, "Ask the coach", "From the lesson") wait for A5-06.
- A5-04: done. Practice at 360 px: tiles, the graduation checklist, an open practice order
  (a resting limit buy) and its Cancel, recent fills, "Switch to real money…" (native "Use
  real money?", Keep practising kept practice) and "Reset practice account…" (native
  dialog: Keep account kept everything, Reset gave $10,000 and 0 trades). No sideways
  scroll, every control at least 48 px. Fixed (desktop too): the reset form opened below
  the fold with focus lost on the page; it now takes focus on its first line and scrolls
  into view, and "Don't reset" hands focus back to the button.
- A5-03: done. Trade at 360 px in Guided practice: buy and sell, every step, the order
  options (limit, market, until cancelled), a refusal over the plan's ceiling, Review, the
  native practice dialog and the result. Fixed: search results sat under the keyboard
  (`SearchBox`, every search: the box moves to the top and the list fits above the
  keyboard; a "Not available in Guided mode" reason gets its own line); Trade's holdings
  and reason radio rows were 21 px (now 48); the gauge's "Ceiling 35%" broke over two
  lines into the next row; a market order's summary named "Limit order". User decision
  2026-12-21: a sell's Review line reads "Sell about {qty} shares of {Name} at {limit} or
  more" (it said "at up to", wrong for a sell; desktop too). Not checked on the emulator:
  Guided with real money (live trading on, the real submit dialog).
- A5-02: done. Today, Discover (ideas, a fund list, a company list, company search, the
  company page) and Holdings at 360 px in Guided practice, with a practice AAPL holding: no
  sideways scroll, every control at least 48 px. Fixed: "Needs your attention" rows put
  their buttons beside the sentence ("Open lesson" off screen); they now stack. Holdings
  cards had the desktop column headers above them (new `DataTable` column option
  `textHeader`). Glossary terms (`Term`, desktop too): the popup ran off the right edge,
  took the all-caps style of a card label, and a tap on a term in a card also opened the
  card; now it shifts to fit, keeps plain text, and the tap stops at the term.
- A5-01: done. First run on the phone = the desktop's (D-A11): Welcome → About you → My
  plan → money, then Today; the Android-only Pro check at first run and its "Turn on Pro
  mode…" button are gone, and `mode.rs` needs an accepted plan before the first Pro unlock
  on every platform (`PLAN_REQUIRED` removed). Fixed on the way (desktop too): the safety
  tour could open over `/welcome` for one render when the profile read came back empty;
  the redirect now holds it before moving. About-you radio rows are 48 px on the phone.
  Checked on the emulator (fresh install, mock): no tour over Welcome, the tour after
  leaving it, every step at 360 px with no sideways scroll, plan accepted → the Pro check →
  the native "Turn on Pro mode?" dialog → Pro; with the plan skipped, `mode_set_pro` →
  "Accept your plan first." and no dialog, Today shows "Finish your plan". Still desktop
  wording, left for later A5 tasks: the Pro dialog's "with one click", the coach's key
  hints ("this computer", "system keychain").
- A4-02: done. Android prod builds check the published `latest.json` once at launch and on
  "Check for updates" (a plain GET, `updater::LatestJsonSource`); a newer plain `X.Y.Z`
  shows as a dot on More, a first row in the More sheet and in Settings → Updates (back on
  the phone), with **Open release page** (opens the newest release; nothing installs,
  `install_update` refuses). Checked: unit tests (version order, `latest.json` reading,
  same URL as the desktop updater), an opt-in test that read the real published
  `latest.json`, and on the emulator (mock build, with a hand-sent
  `update-available` for 0.2.4): the More dot, the sheet row, the row going to Settings →
  Updates, and Open release page opening Chrome. The Android prod build compiles. Not
  checked on the emulator: a real check against GitHub (mock builds never check; a prod
  build talks to the real API).
- A4-01 upload and A4-03: done with 0.3.0 (2026-12-21). The Release workflow added the
  signed `InvestPro_0.3.0_android-arm64.apk` to the draft; the user installed it on a phone
  and published the release. The first try showed "App not installed": an old debug build
  (debug key) was still in the phone's Private space (see `docs/RELEASING.md`). The first
  draft still had Tauri's launcher icon; fixed in #33 and the draft rebuilt before publishing.
  The Android plan is complete.
- A2-09: done. Omni on the phone against the mock: consent, a message, the answer and its
  order card at 360 px. Back now closes the dock; with the keyboard up the composer sits
  on it. Fixed a lost tap: Send above the keyboard moved before its click landed (the
  keyboard check reacted to the field losing focus at once; it now waits 400 ms). A card
  that opens a page (ticket, replace, screener) closes the dock, which would cover it.
- A2-08: done. Research: a "Section" dropdown replaces the tab row on the phone; every
  section checked at 360 px on the emulator (nothing scrolls sideways, tap targets
  48 px). Statements no longer draw a stray row of period labels
  above the cards, and the filing dates (a desktop tooltip) are written out.
- A2-07: done. Option chain as calls or puts with the strike fixed (it scrolls sideways),
  the Options page, and an instruction end to end against the mock (radio rows now 48 px;
  the native confirm keeps the OSI spaces). Checked on the emulator at 360 px.
- A2-06: done. Screeners: filters in a bottom sheet (summary card with Edit filters and
  Run; errors open the sheet, results close it), full-width filter fields, results as cards
  with Select all only, Send to watchlist. Checked on the emulator at 360 px.
- A2-05: done. Markets (calendar as cards instead of a sideways table), the instrument page
  (actions two a row; News and Events tabs) and watchlists at 360 px. Fixed on desktop too:
  the watchlist "Trade" button was still a disabled Phase 2 placeholder; it now opens the
  ticket (side Buy) or the Guided trade. "Create a watchlist first" is written out.
- A2-04: done. On the emulator against the mock: batch of two, preview (and its 60 s
  expiry), PIN, native "Send 2 live orders?", results; Replace (Before/After, native
  confirm), Cancel, the three order tabs, and a timed-out submit (callout, then the lookup
  finds it). Back now closes the Replace card instead of leaving Orders. The UNKNOWN row
  itself wasn't seen: the mock always stores the order, so the lookup finds it first; its
  actions are covered by unit tests.
- A2-03: done. The ticket at 360 px: every order type (the trailing offset row), Good till
  date, VWAP/TWAP times, DMA destination, the short callout, option contracts (OSI kept,
  writing blocked) and field errors. Disabled options' reasons are written out under each
  select; the bottom bar hides while the keyboard is up.
- A2-02: done. Portfolio at 360 px: no sideways scroll, no split figures; tiles are rows
  (UI_SPEC §4.1), the range control sits above the history chart, positions are cards (A1).
- A2-01: done. The safety tour, Connect and Settings use the phone's wording (UI_SPEC
  §6.4, §5.1, §5.10 "Android"): tap, fingerprint or screen lock, leaving the app, "this
  phone". Settings has no Updates card, tray checkbox or logs button. The Pro check at
  first run was already in place (D-A5). The Guided coach's key hints still say "this
  computer" and "system keychain" (A5).
- **Emulator on the Mac**: SDK in `~/Library/Android/sdk`, AVD `InvestPro_Pixel`; run the
  mock with `adb reverse tcp:4011 tcp:4011`. Pressing Back on the first screen closes the
  app and ends its process (not a crash).
- **Building on Windows**: `tauri android build` needs symbolic links, so Developer Mode has
  to be on. Without it the build stops after the Rust library; copying the library to
  `jniLibs/arm64-v8a` and `tauri.conf.json` to `assets`, then running
  `gradlew assembleArm64Debug -x rustBuildArm64Debug`, also works.
- Claude Code sessions on this PC need `pnpm_config_node_linker=hoisted` and `CI=true`.
  `ANDROID_HOME` and `NDK_HOME` are set for the user; open a new terminal to see them.

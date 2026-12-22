# InvestPro User Guide

_For InvestPro 0.3.x — macOS, Windows, Linux and Android._

---

## Welcome

**Your investments, on your desktop or phone. Clear, calm, and built to protect your money.**

InvestPro is a free, open-source desktop and Android app for trading with your ClearStreet account — and it's the rare trading app that cares as much about how it feels to use as what it can do.

**Easy on the eyes, easy on the mind.** A clean, dark interface designed to be calm instead of loud. Numbers line up so you can read them at a glance, and colors always mean the same thing: green for gains, red for losses, a gentle violet whenever you're playing with practice money, teal for the AI coach, and amber whenever something is live. Everything works with just your keyboard on desktop and with clean touch layouts on a phone, running fast and native on your computer or Android device — no web browser in sight.

**Two ways to trade.** _Pro mode_ is the full toolkit for experienced investors: live dashboards, stock and option chains, screeners, watchlists, price alerts, professional charts, and an order desk that handles even the most complex trades. _Guided mode_ is for everyone else: answer a few questions about yourself, get a simple plan, practice with pretend money at real market prices, and make each trade step by step — the app checks your work and warns you about common mistakes before you commit. An optional AI coach explains confusing terms, reviews your trades, and gives you a monthly recap of your habits. It never places a trade for you. Ever.

**Safety built in, not bolted on.** Real trading is always off when you open the app. Every trade needs your explicit confirmation in a pop-up the app can't fake or skip, and a record is saved before anything is sent. If your internet blips mid-trade, InvestPro follows up until it knows exactly what happened — no mystery orders, no duplicates. And your account key is locked away in your device's own secure storage, never shared, never shown, never logged.

**Works on Mac, Windows, Linux, and Android.** Free, open source, no account required, no subscription, no middleman.

> _InvestPro is a tool, not advice. You're responsible for every trade you make._

---

## Contents

1. [Getting started](#1-getting-started)
2. [The safety tour: how InvestPro protects you](#2-the-safety-tour-how-investpro-protects-you)
3. [Choosing your mode](#3-choosing-your-mode)
4. [Guided mode](#4-guided-mode)
5. [The coach](#5-the-coach)
6. [Pro mode](#6-pro-mode)
7. [Settings](#7-settings)
8. [Keyboard shortcuts](#8-keyboard-shortcuts)
9. [When things go wrong](#9-when-things-go-wrong)
10. [Glossary](#10-glossary)

---

## 1. Getting started

### Install and launch

InvestPro runs on macOS, Windows, Linux and Android (7.0+, arm64). On Android, download
the signed APK from the Releases page and open it; because it isn't from Google Play,
Android will ask you to allow installs from your browser or Files app the first time. When
you first open InvestPro, you'll see the **Connect** screen.

### Connect your ClearStreet account

1. Copy the API key from your ClearStreet dashboard.
2. Paste it into the **API key** field. InvestPro reads its expiry date from the key and
   shows it to you.
3. Press **Connect**.

Your key is stored in your device's own secure storage (the macOS Keychain, Windows
Credential Manager, the Linux Secret Service, or the Android Keystore — with cloud backup
and device transfer turned off on Android). It is never shown again, never written to a
plain file, and never sent anywhere except ClearStreet.

**On Linux without a keychain:** InvestPro saves your key in an encrypted file instead and
asks you to choose a passphrase (at least 10 characters). You'll enter that passphrase
each time InvestPro starts. After five wrong attempts, there's a 30-second wait. If you
ever forget the passphrase, "Forgot passphrase" deletes the file and you can paste your
key again.

### The first-run experience

- **New installs** start in **Guided mode with practice money** and walk you through a
  short welcome (about 5 minutes): a few questions about you, a simple plan, and a
  practice account. See [Guided mode](#4-guided-mode).
- **Existing installs** start in **Pro mode**. You can switch modes any time from the
  chip in the top bar (or inside the top bar's **Account and status** sheet on a phone).

### Moving around

**On desktop:**

- **Top bar** — account picker (when you have more than one account), search
  (⌘K / Ctrl+K), market status ("Market open · closes 16:00 ET"), the **Guided** / **Pro**
  mode chip, the **PRACTICE** or **REAL MONEY** chip (in Guided mode), the **LIVE
  TRADING** switch (hidden while using practice money), the red **Cancel all** button, and
  the ✦ button (Omni AI in Pro mode, the Coach in Guided mode).
- **Side nav** — your screens, in order.
- **Status bar** — connection health, how fresh each kind of data is ("Quotes 2s ago"),
  and when your key expires. If data gets old, it turns amber and says "stale".

**On a phone (Android):**

- **Top bar** — the **Account and status** button (with a connection dot; opens a sheet
  with your account picker, mode and money chips, market status and data freshness), the
  **Search** button (opens a full-screen search sheet), **PRACTICE** or the **LIVE
  TRADING** switch, and **Cancel all** (always visible).
- **Bottom bar and More sheet** — the first four screens sit in the bottom bar; **More**
  opens a sheet with the rest of your screens, **Omni AI** / **Coach**, and any available
  update notice.
- **Cards and touch** — tables stack into cards so you don't have to scroll sideways (only
  the option chain scrolls sideways, with strikes fixed), controls are 48 px touch targets,
  and price and quantity fields open the decimal keypad.
- **Back button** — closes any open sheet, modal or dock first, then goes back a page,
  then leaves the app.

---

## 2. The safety tour: how InvestPro protects you

The first time you connect, a four-step tour explains the safety model. You can reopen it
any time from **Settings → Safety → Show safety tour**. The short version:

1. **Live trading starts off — every time.** While the top-bar switch reads _LIVE TRADING
   OFF_, nothing can be submitted: no new orders, no replaces, no option instructions.
   You can still look around and preview. Turning it on needs a click or tap on the switch
   and **Turn on** in a system dialog — plus your **fingerprint or screen-lock PIN on
   Android** (a phone without a screen lock cannot turn live trading on). Turning it off
   is one click or tap, no confirmation. It also turns itself off when your key expires,
   is removed or locked, when you switch accounts or modes, when you paste a new key, when
   you close the window to the tray on desktop, or when you leave the app on Android
   (Home, app switcher, notification shade, split screen, or screen lock — opening the
   chart keeps live trading on).

2. **Every order is previewed first.** Press **Preview batch** and ClearStreet checks the
   orders; InvestPro shows the estimated cost or proceeds and your buying power after.
   Preview never sends anything. Only orders in a preview can be submitted, and a preview
   lasts 60 seconds.

3. **You confirm every action in a system dialog.** Submit, replace, cancel, cancel all
   and option instructions each open a dialog that lists exactly what will be sent.
   Nothing goes to ClearStreet until you press the confirm button (pressing Escape, Back,
   or tapping outside sends nothing). No keyboard shortcut can submit an order, turn on
   live trading, or cancel all. Order changes are never retried automatically — if
   ClearStreet's answer doesn't arrive, the order shows as **UNKNOWN** and you decide what
   to do next.

4. **Cancel all is your kill switch.** The red **Cancel all (n)** button cancels every
   open order in the selected account. It works even when live trading is off (you still
   confirm first). Filled shares are not reversed.

---

## 3. Choosing your mode

The chip in the top bar ("Guided" or "Pro" — inside the **Account and status** sheet on a
phone) opens **Settings → Mode**.

- **Guided mode** is the simpler experience: a plan, practice money, step-by-step trades,
  a journal, lessons, and the coach.
- **Pro mode** is the full terminal. To switch to Pro from Guided, you need an accepted
  plan and you must pass a short **Pro mode check** (a few questions confirming you
  understand what real orders do).
- **Practice vs. real money** is a separate choice inside Guided mode. Switching to real
  money always asks in a system dialog.

---

## 4. Guided mode

Guided mode's screens: **Today, Discover, Holdings, Trade, Journal, Learn**, then
**Practice** (only with practice money) and **Settings**. On desktop these are in the side
nav; on a phone **Today, Discover, Holdings, Trade** sit in the bottom bar and the rest
(plus **Coach**) are under **More**.

While you're using practice money, a violet **PRACTICE** badge appears everywhere and a
violet line frames the screen, so practice never looks like real. With real money, a
**REAL MONEY** chip shows instead.

### 4.1 Your first run: welcome, questions, and your plan

The welcome flow takes about 5 minutes and has four steps:

1. **Welcome** — a short introduction.
2. **About you** — seven questions: what you're investing for, when you might need the
   money, your experience, what you'd do in a 20% drop, whether avoiding losses or growth
   matters more, emergency savings, and high-interest debt. (If you have no emergency
   savings or carry credit-card debt, InvestPro gently notes that many people handle those
   first — but you can continue.)
3. **My plan** — your plan, which Guided mode uses to check every trade. You set:
   - **Target mix**: broad funds / single companies / cash (must add up to 100%).
   - **Limits**: most in any one company (default 10%), a hard ceiling (35%), and a
     cool-off threshold (20%).
   - **Review frequency** and a summary "In my own words".
   - **"I won't"** items — margin, short selling, options, day trading, OTC stocks — all
     kept off in Guided mode.

   The plan starts from a starter template (or a coach draft, if the coach is on). You can
   **Accept plan** or **Save as draft**; a draft isn't used until you accept it.

4. **Practice or real?** — Practice is pre-selected and recommended. Choose your practice
   amount (default $10,000, from $1,000 to $1,000,000).

You can skip for now, but Today will keep showing a "Finish your plan" card until a plan
is accepted.

### 4.2 Today

Your home screen. From top to bottom:

- **Plan health** — "You're on track", "Slightly off your plan", or "Needs your
  attention", with plain-language reasons: drift from your target mix, a position over
  its limit, a big move today, earnings soon, an unconfirmed order, or an expiring key.
  A mix bar compares _Now_ with _Your plan_.
- **Today's brief** (coach) — a short daily summary of your holdings, news and events.
- **Needs your attention** — the same reasons as a list, each with a **Review**,
  **Rebalance…** or **Open lesson** action.
- **Holdings** — a plain-language table: what each holding _is_ ("Broad fund" or "Single
  company · sector"), its value, gain since you bought it, and its share of your
  portfolio (with an "over limit" badge when it's above your plan's limit).

### 4.3 Discover

Ideas to look into, based on your plan — "Nothing here is a recommendation." Starter
ideas include core broad funds, dividend payers, large steady companies, and a search for
companies you already know.

### 4.4 Making a trade (step by step)

The trade flow has six steps, and the PRACTICE badge or REAL MONEY chip is always visible:

1. **What** — search for a stock or fund (options and OTC aren't available in Guided
   mode), and choose Buy or Sell.
2. **Why** (required) — pick your reason: "It's part of my core plan", "I believe in the
   company long-term", "Rebalancing to my plan", and so on. InvestPro adds gentle notes
   for risky reasons — for "Someone recommended it" it reminds you to check how it fits
   your plan; for "It's going up fast" it warns about chasing.
3. **How much** — enter dollars or shares. A live gauge shows how many shares that is,
   what the position would be as a share of your portfolio (with your limit and ceiling
   marked), and your cash left after. Orders that break your plan's rules are blocked
   with an explanation.
4. **How** — InvestPro places a _protected_ order by default: a limit order a little
   above today's ask (or below the bid when selling), for today only, so it won't fill
   at a worse price. You can change the order type, price, and duration.
5. **Coach check** — "Before you decide": a list of facts, each with a ✓, ⚠ or ✗ —
   plan limits, cash left, earnings soon, chasing a spike, panic selling, possible wash
   sales, day trades, and the 30-second cool-off for large orders. The coach adds a short
   note explaining them (or, if the coach is off, the facts still apply).
6. **Review and confirm** — the trade in plain words, the estimate, and whether it's
   practice or real money. Large orders get a 30-second countdown before the send button
   works. Press **Send order…** and confirm in the system dialog (real money).

### 4.5 Practice

"Pretend money, real prices. Nothing here is sent to ClearStreet."

- Tiles for practice value, cash, gain since start, and trades made.
- Open practice orders (cancel with one click — no dialog) and recent fills.
- **Graduate to real money** — a checklist: accept your plan, make 5 practice trades with
  a reason, do one rebalance, finish the basics lessons. It's a suggestion, never a gate.
- **Reset practice account…** to start over with a new amount.

Note: practice cash settles right away; real trades take a business day to settle.

### 4.6 Journal

"Why you made each trade, and what you learned." Every trade records your reason, the
checks shown at the time, and what happened next. Filter by All / Practice / Real.

### 4.7 Learn

Eight short lessons (3–5 minutes each) in four groups: **Basics** (what is a stock, what
is an index fund, diversification), **Placing orders** (limit vs market), **Risk**
(earnings days, what drops feel like), and **Taxes basics** (short vs long-term gains,
wash sales). Each lesson ends with a short quiz and a **Mark as done** button, and
lessons are linked from everywhere the idea comes up — glossary words, trade checks, and
plan-health reasons.

---

## 5. The coach

The coach is an optional AI assistant (powered by Claude, using **your own** Anthropic
API key). It explains, reviews and suggests — **it never places an order.**

### Setting it up

Open the coach (✦ in the top bar, or ⌘J / Ctrl+J on desktop; **More → Coach** on a phone,
where it opens full screen) and press **Set up the coach**. The consent screen lists
_exactly_ what is sent to Anthropic (your plan, holdings, journal, prices, your questions)
and what never is (your API keys, your account number or name). Then paste your Anthropic
key — it must be for a **single workspace**, not your whole organization — and set a
**monthly limit** ($1–$100, default $10). The coach stops for the rest of the month when
it reaches the limit.

### What it can do

- **Answer questions** about your screen — suggested questions appear as chips on every
  screen ("Am I on track with my plan?", "What does this company do?").
- **Explain terms and companies**, with citations and links back to lessons.
- **Write a daily brief** on Today, and a monthly review of your habits.
- **Note your trades** — a short explanation of the checks shown before you decide.
- **Turn words into tools** — describe an alert ("tell me if Apple drops below $180") or
  a search, and it fills in the form for you to review.
- **Suggest rebalances** — as a batch you preview and confirm yourself, through the same
  safety gates as any other trade.

Every suggestion card carries the note: _"The coach only suggests. Nothing happens until
you review and confirm."_ Every answer carries a disclaimer: the coach is educational,
not investment advice, and it can be wrong.

A spend meter in the dock footer shows "This month: $X of $Y". You can change the limit,
the model per task, or turn the coach off entirely in **Settings → Coach**.

---

## 6. Pro mode

Pro mode's screens: **Portfolio, Orders, Markets, Watchlists, Screeners, Options,
Research, Alerts**, then **Settings**. On desktop these are in the side nav; on a phone
**Portfolio, Orders, Markets, Watchlists** sit in the bottom bar and the rest (plus
**Omni AI**) are under **More**.

### 6.1 Portfolio

Your dashboard: four tiles (net liquidation, day P&L, buying power, margin used), an
**Exposure** section (gross, net, long and short), a portfolio history chart (1D / 1W /
1M / YTD), and your positions table. The right rail shows a watchlist and your recent
fills. Click any position to open its instrument page.

### 6.2 Markets

A read-only overview: market hours and sessions (New York time), index ETF tiles
(SPY, QQQ, DIA, IWM), the US economic calendar for the next 7 days, and top headlines.

### 6.3 Placing orders

The **Orders** screen has the order ticket on the left and the batch preview and order
lists on the right.

1. **Fill in the ticket**: symbol (with a live quote strip), Buy/Sell, quantity, order
   type (Limit, Market, Stop, Stop limit, Trailing stop, Trailing stop limit), the
   fields that type needs, time in force (Day, Good till cancel, and more), and strategy
   (SOR, VWAP, TWAP, DMA). Invalid combinations are disabled with a tooltip, not hidden.
2. **Shorts are checked for you.** If a sell would open a short, an amber callout says
   so; if you hold shares, the sell is split into a closing leg and an opening leg, with
   borrow rate and Rule 201 notes. Blocked shorts (hard to borrow, not shortable, cash
   account) explain why, and writing options isn't supported.
3. **Add to batch** (up to 50 orders) and press **Preview batch**. Each order shows
   READY or REJECTED with the reason. The estimate assumes a full fill at the limit
   price — it's not a guarantee.
4. **Turn on live trading** (top bar), then **Submit**. A system dialog lists every
   order, the account, and the estimate. Press the confirm button to send; anything else
   sends nothing.

**Order lists** have three tabs: Open, Fills today, All orders. From an open order you
can **Replace** (preview the change, then confirm in a system dialog) or **Cancel**.

**UNKNOWN orders.** If a submit's result never arrived, the order shows as
_UNKNOWN · CHECKING_ or _UNKNOWN · NOT FOUND_ (amber). InvestPro looks it up by its
client ID automatically and never resubmits on its own. You can **Check now**,
**Dismiss**, or **Send again…** (which builds a fresh preview with a new client ID —
nothing is sent until you submit it like any batch).

**Cancel all (n)** in the top bar cancels every open order after one confirmation. It
works even with live trading off.

### 6.4 Instruments, watchlists and screeners

- **Instrument page** — quote, badges (easy to borrow, marginable, fractionable), Buy /
  Sell buttons, chart, option chain, and tabs for overview, news and events.
- **Watchlists** — create lists, add symbols, see live quotes, and trade straight from a
  row.
- **Screeners** — build filters (field, operator, value) in a collapsible filters card (or
  a bottom sheet on a phone; it collapses automatically after a run finds results, showing
  a summary of the filters and sort), pick **Sort by** and **Order** (saved with the
  screener; new screeners default to largest market value first), see company logos beside
  results (fetched directly by InvestPro so the app window never contacts other sites),
  save screeners, and check rows (or **Select all loaded results**) before pressing
  **Send to watchlist…** (with nothing checked, every loaded result is sent).

### 6.5 Options

- **Option chains** — expiry tabs, calls and puts around the strikes, with bid, ask,
  last, IV, delta and open interest. Click a price to load the ticket.
- **The Options screen** — find an underlying, see contracts **expiring in the next 7
  days** (with ITM / near-the-money flags), all your option positions, and your option
  instructions.
- **Option instructions** — for held long contracts, an **Instruction…** button opens a
  dialog: Exercise / Do not exercise / Contrary exercise, and a quantity. It goes through
  the same native confirmation, and results are kept in the Instructions list on both the
  **Options** and **Orders** pages.

### 6.6 Research

Per-symbol research: fundamentals, income statement, balance sheet, cash flow, analyst
consensus and price targets, earnings call transcripts, corporate events (earnings,
dividends, splits, IPOs), and news. News headlines open in your system browser.

### 6.7 Alerts

Create rules like "price above 215.00", "moves 5% from previous close", or "position P&L
below −$500". Fired alerts raise a notification and highlight the row.

- **On desktop**, alerts are only checked while InvestPro is running — turn on **tray
  mode** in Settings to keep them running in the background.
- **On Android**, turn on **Watch price alerts in the background** in Settings →
  Notifications (or from the Alerts screen) to run a background foreground service with a
  notification you can stop at any time. Price alerts keep checking every 15 seconds while
  the market is open (60 seconds when closed), even when the app is off screen or closed.
  P&L alerts and option-expiry reminders are checked while the app is open. Notification
  permission is asked only when you turn watching on or save your first alert, and the
  Alerts screen says plainly whenever alerts are not being watched.

### 6.8 Omni AI

The ✦ button on desktop (or **More → Omni AI** on a phone, where it opens full screen)
opens **Omni**, ClearStreet's own AI chat. It can suggest orders, changes and cancels,
open charts and screeners — but it only _fills in the forms_. "Omni only fills in the
form. Nothing is sent without your preview and system confirmation." Omni needs a
one-time consent screen before it can read your account data; you can turn it off in
Settings.

### 6.9 Chart window

**Open chart** on an instrument opens a separate window on desktop — or a dedicated chart
screen (`ChartActivity`) on Android — with the TradingView Advanced Chart. It's for
display only — order prices always come from ClearStreet, and chart data may differ from
ClearStreet prices. On Android, opening the chart and pressing Back keeps live trading on.

---

## 7. Settings

Cards in order:

- **Guided mode:** **Mode**, **Safety**, **Account**, **Trading**, **Polling**,
  **Notifications**, **Omni**, **Coach**, **Updates**, **About**.
- **Pro mode:** **Safety**, **Account**, **Trading**, **Polling**, **Notifications**,
  **Omni**, **Updates**, **About**, **Mode**.

What each card covers: **Mode** (Guided/Pro, practice/real), **Safety** (reopen the safety
tour), **Account** (connected account, replace or delete your key), **Trading** (row
density, default order type and time in force), **Polling** (read-only update intervals),
**Notifications** (alert notifications, option-expiry reminders, and tray mode on desktop
or **Watch price alerts in the background** on Android), **Omni**, **Coach** (Guided only:
status, spend, monthly limit, models, key), **Updates**, and **About** (version, build,
and **Open logs folder** on desktop).

- **Replacing or disconnecting your key turns live trading off.** Disconnect deletes the
  saved key after you confirm.
- **Updates**: release builds check quietly once at launch. On desktop, installing always
  asks in a system dialog, turns live trading off, and waits until no order is being sent.
  On Android, an available update shows under **More** and in **Settings → Updates** with
  **Open release page** — download and open the new APK to install it over the existing
  app (same signing key, keeping your settings, alerts and saved key).
- **Logs** (desktop only: **About → Open logs folder**) cover the last 7 days and never
  include your API key.

---

## 8. Keyboard shortcuts

Keyboard shortcuts apply on desktop.

| Keys                                                | Action                                 |
| --------------------------------------------------- | -------------------------------------- |
| ⌘K / Ctrl+K                                         | Focus search                           |
| ⌘1…⌘8 / Ctrl+1…8 (Pro) · ⌘1…⌘7 / Ctrl+1…7 (Guided)  | Side nav items, in order               |
| ⌘J / Ctrl+J                                         | Toggle Omni (Pro) / the coach (Guided) |
| B / S (on an instrument page, outside a text field) | Open the ticket as Buy / Sell          |
| ⌘Enter / Ctrl+Enter (in the ticket)                 | Preview batch                          |
| Esc                                                 | Close a popover, dock, or dialog       |

There is deliberately **no shortcut** that submits an order, turns on live trading, or
cancels all.

**On Android**, the system **Back** button closes an open sheet, modal or dock (Omni /
Coach) first, then goes back to the previous page, then leaves the app.

---

## 9. When things go wrong

- **"Key expired or revoked."** Live updates pause and live trading turns off. Paste a
  new key from the banner or Settings.
- **"Can't reach ClearStreet. Retrying…"** A network problem; InvestPro keeps trying.
- **"ClearStreet is rate limiting requests."** Updates slow down automatically. Order
  changes during a rate-limit pause are refused with "Nothing was sent" — they never go
  out late.
- **An order shows UNKNOWN.** See [UNKNOWN orders](#63-placing-orders). InvestPro never
  resubmits on its own; check the order list before acting on it again.
- **Errors show a request ID.** If you report a problem, include the request ID shown
  under the error — on desktop it's also in the log files (Settings → About → Open logs
  folder).
- **Something looks like a bug?** "Something went wrong inside InvestPro. This is a bug;
  please report it." — please do, on the project's GitHub repository.

---

## 10. Glossary

Terms with a dotted underline in Guided mode are glossary chips — hover, focus or tap
them for a plain-language definition, and "Read more" where a lesson covers the idea.

- **Broad fund** — an investment that holds hundreds of companies in one. Also called an
  index fund or ETF.
- **Diversification** — spreading your money out so one company's bad year doesn't sink
  you.
- **Limit order** — an order that only fills at your price or better.
- **Market order** — an order that fills immediately at the current price.
- **Wash sale** — selling at a loss and buying the same thing back within 30 days, which
  can affect your taxes.
- **Day trade** — buying and selling the same thing on the same day.
- **Short selling** — selling something you don't own, hoping to buy it back cheaper.
  (Not available in Guided mode.)
- **ITM (in the money)** — for an option, the underlying's price is past the strike.

---

_InvestPro is free and open source (Apache 2.0). It is a tool, not advice — you're
responsible for every trade you make._

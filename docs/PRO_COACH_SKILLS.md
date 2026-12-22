# Pro coach with trading-skill knowledge: feature plan

Status: **planning only; no go-ahead to build.** Nothing here is built. PC-D1 is decided
(2026-12-20: yes, the coach will be available in Pro mode). The user has not approved
starting any phase; PC-D2…PC-D8 (§8) and that go-ahead come before any task in
`TASKS.md` § Pro coach starts. Until then the
build docs win: `NOVICE_REDESIGN.md` D-N4 (Pro mode unchanged), `SAFETY.md` §9.4
(C-rules), `IPC.md` § Novice redesign, `UI_SPEC.md` §10. When a phase is approved, its
contract changes go into those docs first (as N0 did), and this file stays as the
rationale.

Written 2026-12-20; baseline updated for release 0.3.0 (desktop + Android).

---

## 1. Summary

Two related changes:

1. **Make the Claude coach available in Pro mode.** Today the coach is Guided-only and
   Pro mode shows only the Omni dock.
2. **Teach the coach what the open-source `trader-skill` pack covers**
   (<https://github.com/Jakeschincariol/trader-skill>, MIT, 11 Claude Code skills): risk
   checks before an order, sizing to a budget, rebalancing, tax lots, and reading public
   filings (SEC 13F, House periodic transaction reports).

The pack can't be installed into the app. Its skills are `SKILL.md` files that tell
Claude Code to run Python scripts from the skill's folder. The InvestPro coach is a Rust
client for the Anthropic Messages API with a fixed list of read-only tools
(`SAFETY.md` C-3). So "integrating" means **porting**:

- the skills' **guidance** goes into route prompts (bump `PROMPT_VERSION`);
- their **logic** is rewritten in Rust with `Decimal` money and quantities, as Rust facts
  the model explains (C-6) or as new read-only tools (C-3);
- their **orders** stay out: the one skill that places orders (`trader-broker`) is not
  ported (§4).

## 2. Where things stand (0.3.0)

| Area | Today | Where |
|---|---|---|
| Coach dock in Pro | Not shown. Pro shows the Omni dock only. A test checks "no coach anywhere" in Pro and that `coach_status` is never called. On Android phones, `BottomNav.tsx` switches the More-sheet label between Coach & Omni, and `CoachDock` renders full-screen. | `src/features/coach/CoachDock.test.tsx` ("Pro: today's Omni dock…"), `src/features/shell/BottomNav.tsx` |
| Coach commands in Rust | Do not check the mode, except the Guided flows they hang off. | `src-tauri/src/commands/coach.rs` |
| Pre-trade review | Guided only (`GUIDED_ONLY_MESSAGE`), part of the Guided trade flow. | `commands/guided.rs`, `coach/routes/pretrade.rs` |
| Rebalance assistant | Guided only (`GUIDED_ONLY_MESSAGE`). Proposals go to the batch preview (S-14). | `commands/rebalance.rs`, `coach/routes/rebalance.rs` |
| Tools | 20 read-only tools on a fixed allow-list; a test proves there's no write path. | `coach/tools.rs` |
| Prompts | Written for a novice in Guided mode. `PROMPT_VERSION` "6". | `coach/prompts.rs` |
| Decision | D-N4: Pro mode is today's app, unchanged. | `NOVICE_REDESIGN.md` §9, `PLAN.md` §12 |

## 3. What each skill becomes

| Skill | Plan | Phase |
|---|---|---|
| `trader-risk` (checks an order against limits, PASS/BLOCK) | Ported as **Pro pre-trade facts** computed in Rust: position % after the fill, cash buffer left, orders today, a duplicate of an open order, a ticker on the user's own "avoid" list. **Advisory in Pro**: shown and explained, never blocking. The S-rules gate stays the only gate. | PC2 |
| `trader-budget` (sizes a target mix to a budget) | Its method goes into the rebalance proposal builder: cash buffer off the top, weights renormalised, a per-stock cap with the excess shared pro rata, slices under a minimum dropped, leftover cash shown as "left idle". `Decimal` throughout, unit-tested. | PC2 |
| `trader-rebalance` (rebalances when drift exceeds a band) | Already covered by the `Rebalance` route. A Pro version produces batch drafts for the existing batch preview (≤ 50 orders, S-14) and one native confirm. | PC1 |
| `trader-tax` (cost-basis lots, harvesting, wash sales) | `docs/NOVICE_REDESIGN.md` §8 verified that ClearStreet's `2025-10-31` spec has **no lot-level data** (`Position` has only `avg_price`/`cost_basis`). Only re-check if ClearStreet ships a newer spec: if a newer spec adds lots, add a `get_tax_lots` read tool and wash-sale facts; otherwise wording for the prompt only, with "the app can't see your lots" said plainly. | PC2 |
| `trader-screener` | Covered by `nl_screener` and `run_screener`. Prompt wording only. | PC1 |
| `trader-news` | Covered by `get_news` (ClearStreet). Prompt wording only. | PC1 |
| `trader-alerts` | Covered by `nl_alert` and `alerts.rs`. Its Yahoo Finance price source is **not** used; quotes stay ClearStreet's. | PC1 |
| `trader-analyst` | Covered by `get_fundamentals`, `get_analyst_consensus` and `get_transcript_excerpt`. Prompt wording only. | PC1 |
| `trader-copycat` (13F holdings → target weights) | New read tool `get_13f_holdings` (SEC EDGAR). Shows the filing's date, says what a 13F can't show (shorts, cash, bonds, foreign shares, prices paid), names the firm, not a person. Output is "here is what the filing shows" and how it compares to the user's holdings, never "copy this". | PC3 (optional) |
| `trader-pelosi` (House periodic transaction reports) | New read tool `get_congress_trades` (House Clerk). Amounts are ranges, owner codes explained, late filings flagged, "fast, not early" said plainly. Needs PDF parsing (new dependency, PC-D5). Senate stays manual, as in the pack. | PC3 (optional) |
| `trader-broker` (places orders via Alpaca's MCP server) | **Not ported** (§4). | — |

## 4. Out of scope, whatever is decided

- **`trader-broker`, or any order path from the coach.** It calls `place_stock_order` on
  another broker's MCP server. That breaks CLAUDE.md rule 4 (only `safety/` sends
  orders) and C-3. The coach already makes proposal cards (C-4) that go through preview,
  the native dialog and the live switch.
- **Other brokers** (Alpaca, Interactive Brokers) and their keys.
- **Unofficial price endpoints** (Yahoo Finance chart API). Prices stay ClearStreet's.
- **Scheduled or background coach runs** that produce orders.
- **OpenFIGI**, Senate disclosures, the pack's Python scripts and its file outputs
  (`trader/targets.json`, `trader/orders.json`).
- **Any change to the S-rules, N-rules or N-8.** The coach still can't change the mode
  (N-8 last sentence).

## 5. Design

### 5.1 Coach in Pro mode (PC1)
- **Dock.** In Pro, the dock shows the coach, with "Ask ClearStreet Omni" kept as a second
  source (`NOVICE_REDESIGN.md` §4.1 already planned this split). Which opens by default is
  PC-D2. With the coach off or not consented, Pro shows today's Omni dock unchanged.
  On Android phones (shipped in 0.3.0), `src/features/shell/BottomNav.tsx` switches the
  More-sheet entry between Coach and Omni, and `CoachDock` renders full-screen over the
  content area; PC0 will cover phone Pro dock navigation and Settings → Coach as well.
- **Consent and spend.** The same consent screen, key (C-1) and monthly cap (OQ-3); one
  meter across both modes (PC-D6).
- **Prompts.** A Pro variant of the system prompt: no Guided limits to point at, the
  user can hold options and easy-to-borrow shorts, explanations can be shorter and more
  technical. The C-8 guardrails stay identical: no "you should buy/sell", no
  predictions, no price targets, the disclaimer on every surface. `PROMPT_VERSION` bumps.
- **Routes in Pro.** `ask`, `explain_term`, `company_summary`, `daily_brief`,
  `nl_screener`, `nl_alert`, `monthly_review`, `thesis_revisit` work as today. New:
  `pretrade_review` and `rebalance` get Pro variants (advisory review on the Pro order
  ticket; rebalance drafts into the batch preview). `plan_draft` stays Guided.
- **Mode checks.** Each Pro variant checks the mode in Rust, as the Guided ones do now.
  Proposals keep C-4 validation; Pro proposals skip N-10 (Guided limits) but not S-14 or
  any S-rule.

### 5.2 Ported logic (PC2)
- All money and quantities are `Decimal` in Rust and strings in TS (CLAUDE.md rule 3).
- Risk facts and sizing are plain functions with unit tests, computed with the coach
  off (C-6). The model explains them; it can't add or remove one.
- New user settings (Pro risk limits, avoid list) are stored in `kv` or a new migration
  (PC-D7), edited in Settings, never by the coach.

### 5.3 Public-filings tools (PC3, optional)
- New hosts: `www.sec.gov` / `data.sec.gov` (13F), `disclosures-clerk.house.gov` (PTRs).
  Called from Rust only, through the coach's own read-only client, never through
  `ClearStreetApi`.
- SEC asks automated clients for a User-Agent with a contact; what goes there is
  PC-D4 (default: an app name plus a contact the user types, never sent without it).
- Rate-limited (SEC: 10 requests per second), cached in SQLite per filing, results
  wrapped as `<untrusted_data>` (C-7) and truncated.
- PDF parsing needs a crate not in `PLAN.md` §3 (PC-D5). Without it, PTRs are out.
- Advice language: the "copy a famous investor or politician" framing is the riskiest
  part for D-N2. Copy goes through the UI_SPEC §10.14 review before any build is shared.

### 5.4 Attribution
The pack is MIT. Prompt text or logic adapted from it carries the MIT notice in a
new `THIRD_PARTY_NOTICES.md` file (PC-D8).

## 6. Safety and tests

Existing tests that must still pass unchanged: the tool-registry no-write-path test,
S-1 (no `TradingGuard` outside `safety/`), N-8 (coach can't change mode), C-1…C-9.

New tests:
- Pro dock: the coach shows in Pro when consented; Omni is still reachable; with the
  coach off Pro shows today's Omni dock. (Replaces "no coach anywhere" in Pro.)
- Pro pre-trade review never blocks the order ticket, and a coach failure never blocks
  it either.
- Pro rebalance: proposal → batch preview → one native confirm; > 50 orders rejected.
- Sizing: cash buffer, cap with pro-rata spill, minimum-slice drop, rounding, idle
  leftover; all with `Decimal` and golden cases.
- Risk facts: one test per fact, including the 0 and boundary values.
- PC3 tools: offline fixtures only; no test calls SEC or the House Clerk (like CLAUDE.md
  rule 8 for orders); the registry test lists the new tools as read-only.
- Advice-language lint (`src/lib/adviceLint.test.ts`) covers the new Pro copy.
- Golden set: add Pro scenarios (concentration with no Guided limit, option position,
  short position, a 13F comparison) to the 40-scenario set.

## 7. Phases

| Phase | Scope | Done when |
|---|---|---|
| **PC0 Spec (1 d)** | Decisions PC-D1…PC-D8 recorded; D-N4 amended; IPC/SAFETY/UI_SPEC/TESTING/DB_SCHEMA updated; spec checked for lot data | Docs merged; TASKS.md PC-tasks unblocked |
| **PC1 Coach in Pro (3–4 d)** | Pro dock with coach + Omni; Pro prompt variant; Pro pre-trade review (advisory); Pro rebalance → batch preview; prompt wording from screener/news/alerts/analyst | Coach answers in Pro on the mock; Omni still reachable; all existing coach and safety tests pass |
| **PC2 Ported logic (3–5 d)** | Pro risk facts; budget sizing in rebalance; Pro risk settings; tax lots if the spec allows | Every new fact and sizing case has a test; facts show with the coach off |
| **PC3 Public filings (3–5 d, optional)** | `get_13f_holdings`, `get_congress_trades` (if PC-D5), caching, rate limits, fixtures | Both tools work on fixtures; no test calls a live host; the registry test passes |

Total: about 10–15 focused days with PC3, 7–10 without.

## 8. Decisions needed

| # | Question | Decision, or the default if the user agrees |
|---|---|---|
| PC-D1 | Make the Claude coach available in Pro mode? This amends D-N4 ("Pro mode unchanged"). | **Decided 2026-12-20: yes.** Opt-in via the existing consent (default). D-N4 is amended in PC0, when building is approved. |
| PC-D2 | In Pro, which opens by default: the coach or Omni? | The coach, with "Ask ClearStreet Omni" one click away. |
| PC-D3 | Which phases? | PC1 and PC2; PC3 decided later. |
| PC-D4 | For PC3: what contact goes in the SEC User-Agent? | A contact the user types in Settings; PC3 tools stay off until it's set. |
| PC-D5 | For PC3: add a PDF-parsing crate (CLAUDE.md rule 9)? | No; congressional trades stay out unless approved. |
| PC-D6 | One spend cap for both modes, or separate? | One cap and one meter. |
| PC-D7 | Pro risk limits: advisory or blocking, and their defaults? | Advisory only; off until the user sets them. |
| PC-D8 | Attribution for adapted MIT material? | A new `THIRD_PARTY_NOTICES.md` at the repo root. |

Note on tax lots: `docs/NOVICE_REDESIGN.md` §8 verified that ClearStreet's `2025-10-31`
spec has no lot-level cost-basis data (`Position` exposes only `avg_price` and
`cost_basis`). Only re-check if ClearStreet ships a newer OpenAPI spec before PC2.

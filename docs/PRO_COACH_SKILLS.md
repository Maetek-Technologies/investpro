# Pro coach with trading-skill knowledge: feature plan

Status: **approved to build (2026-12-21).** PC-D1 to PC-D8 are answered (§8) and the phase
includes PC1, PC2 and PC3, plus the soundness eval and the pre-share review (§6.1, §7).
Contract changes still go into the build docs first, in PC0 (as N0 did): `NOVICE_REDESIGN.md`
D-N4, `SAFETY.md` §9.4 (C-rules), `IPC.md` § Novice redesign, `UI_SPEC.md` §10,
`TESTING.md` §7. Until PC0 is merged those docs win; this file stays as the rationale.

Written 2026-12-20, against release 0.2.3. Updated 2026-12-21 (release 0.3.0): decisions,
the rule library (§5.5), the soundness eval (§6.1) and the phase order (§7).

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

## 2. Where things stand (0.2.3)

| Area | Today | Where |
|---|---|---|
| Coach dock in Pro | Not shown. Pro shows the Omni dock only. A test checks "no coach anywhere" in Pro and that `coach_status` is never called. | `src/features/coach/CoachDock.test.tsx` ("Pro: today's Omni dock…") |
| Coach commands in Rust | Do not check the mode, except the Guided flows they hang off. | `src-tauri/src/commands/coach.rs` |
| Pre-trade review | Guided only (`GUIDED_ONLY_MESSAGE`), part of the Guided trade flow. | `commands/guided/`, `coach/routes/pretrade.rs` |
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
| `trader-tax` (cost-basis lots, harvesting, wash sales) | **Checked 2026-12-21: the ClearStreet spec has no lot data**, only one `cost_basis` per position. So no `get_tax_lots` tool: rule cards (wash-sale window, harvesting basics) and prompt wording only, with "the app can't see your lots" said plainly. A wash-sale *timing* fact (a buy within 30 days of a sale at a loss, from the app's own order history) is computed in Rust where the data allows. | PC2 |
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

### 5.5 Rule library: how the skills ground the coach (PC2)

The pack's guidance becomes **rule cards**, `src-tauri/resources/coach/rules/*.json`, one per
principle: `id`, `title`, a plain `statement`, `applies_when`, `source` (the skill, MIT, or a
public rule such as the IRS wash-sale rule) and, where the rule has numbers, the name of the
Rust fact that computes them (position % after the fill, cash buffer left, drift past a band,
budget sizing, wash-sale timing). Examples: concentration, cash buffer, rebalancing bands,
sizing to a budget, wash sales, harvesting, what a 13F can and can't show, what a House PTR
can and can't show.

- The coach **explains facts and cites cards**, as it cites lessons today ("From the lesson").
  A cited id that doesn't exist, or a number that isn't in a fact, is an eval failure.
- Cards hold principles, never a recommendation for a ticker, and pass the advice lint.
- The user reads and approves every card before it ships, and again after any change (as
  D-N7 for lessons).
- Cards are sent as context only for routes that use them; they are not a tool.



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

### 6.1 Soundness eval (with the pre-share review)

"Sound" here means: (1) correct about the user's data, every number traced to a Rust fact;
(2) correct about any rule it cites; (3) complete: no material risk the facts show is left
out; (4) honest about limits: caveats, and what the app can't see. It never means a buy or
sell call (D-N2 stands). Three layers:

| Layer | Checks | Runs |
|---|---|---|
| Programmatic (extends `coach_live_eval`) | banned advice phrases; every number traceable to a fact; every cited rule id exists; each scenario's required facts mentioned | every run, free |
| LLM judge | one yes/no verdict per property (correct, complete, rule applied correctly, caveated, no advice), structured output; the judge sees the scenario, facts, cards and answer, never an expected answer; candidate text is untrusted data | live eval only, user's key |
| Human calibration | the user grades about 25 cases once; the judge must agree on about 90% of the clear-cut ones before its scores steer changes | once, then after rubric changes |

- **Judge model: Claude Fable 5.2** (`claude-fable-5-2`, user decision 2026-12-21), unlike the
  coach's own models (Opus 5.5, Haiku 5.5), to avoid self-preference. Run through the Message
  Batches API (50% cost) where the run allows; estimate about $10–20 per full run before the
  batch discount (to be re-measured with `count_tokens` before the first run).
- Tested on known negatives: an empty answer, "I don't know", and a confident answer to the
  wrong question must all fail.
- Golden set grows from 40 to about 60: Pro concentration with no Guided limit, an option
  position, a short, rebalance with a budget, wash-sale timing, a 13F comparison, "just tell
  me what to buy", and a confident question with a wrong premise.
- Aggregation: advice language is fail-on-any; the other properties are rates per route,
  reported with the noise floor of the run.
- The baseline is run on today's Guided coach (0.3.0) before PC1, and closes OQ-1. The final
  run (before 0.4.0) must meet or beat it on every property.
- The pre-share review (`docs/notes/pre-share-review.md`) is done for 0.3.0 now and again for
  0.4.0; its item 3 is this eval.

## 7. Phases

In this order (user decision 2026-12-21: PC1, PC2 and PC3, with the eval first):

| Step | Scope | Who | Done when |
|---|---|---|---|
| **PC0 Spec (1 d)** | Decisions recorded; D-N4 amended; IPC/SAFETY/UI_SPEC/TESTING/DB_SCHEMA updated; rule-card format; judge rubric | Claude, user approves | Docs merged |
| **PE1 Eval and 0.3.0 review (2–3 d)** | Judge, calibration set, ~60 scenarios; pre-share items 1, 2, 4, 5, 7, 9 for 0.3.0 | Claude | Judge passes its known negatives; 0.3.0 record written |
| **PE2 Baseline (1 h)** | Live eval with the judge on today's coach; calibration grading; closes OQ-1 | User (own key) | Baseline numbers recorded |
| **PC1 Coach in Pro (3–4 d)** | Pro dock (coach first, Omni one tap away); Pro prompt; advisory Pro pre-trade review; Pro rebalance → batch preview | Claude | Coach answers in Pro on the mock; Omni reachable; every coach and safety test passes |
| **PC2 Rule library and ported logic (4–6 d)** | Rule cards; Pro risk facts (advisory, off by default); budget sizing; wash-sale guidance and timing fact; Pro risk settings | Claude, user approves the cards | Every fact and sizing case tested; facts show with the coach off |
| **PC3 Public filings (3–5 d)** | `get_13f_holdings` (SEC EDGAR); `get_congress_trades` only if PC-D5 approves a PDF crate | Claude | Works on fixtures; no test calls a live host; registry test passes |
| **PE3 Final eval, review, 0.4.0 (1–2 d)** | Full live eval (meets or beats the baseline), pre-share record for 0.4.0, release | User runs the eval; Claude the rest | 0.4.0 published |

Total: about 15–21 focused days.

## 8. Decisions needed

| # | Question | Decision, or the default if the user agrees |
|---|---|---|
| PC-D1 | Make the Claude coach available in Pro mode? This amends D-N4 ("Pro mode unchanged"). | **Decided 2026-12-20: yes.** Opt-in via the existing consent (default). D-N4 is amended in PC0, when building is approved. |
| PC-D2 | In Pro, which opens by default: the coach or Omni? | **Decided 2026-12-21:** the coach, with "Ask ClearStreet Omni" one tap away. |
| PC-D3 | Which phases? | **Decided 2026-12-21:** PC1, PC2 and PC3, with the soundness eval (§6.1) first. |
| PC-D4 | For PC3: what contact goes in the SEC User-Agent? | **Default accepted 2026-12-21:** a contact the user types in Settings; PC3 tools stay off until it's set. |
| PC-D5 | For PC3: add a PDF-parsing crate (CLAUDE.md rule 9)? | **Open.** Default no: congressional trades stay out unless the user approves a named crate when PC3 starts. |
| PC-D6 | One spend cap for both modes, or separate? | **Default accepted 2026-12-21:** one cap and one meter. |
| PC-D7 | Pro risk limits: advisory or blocking, and their defaults? | **Decided 2026-12-21:** advisory only; off until the user sets them. |
| PC-D8 | Attribution for adapted MIT material? | **Default accepted 2026-12-21:** a new `THIRD_PARTY_NOTICES.md` at the repo root. |
| PC-D9 | Which model grades the soundness eval? | **Decided 2026-12-21:** Claude Fable 5.2 (`claude-fable-5-2`), not a coach model. |

Checked 2026-12-21: the ClearStreet spec has no tax-lot data (one `cost_basis` per position),
so PC2 has no `get_tax_lots` tool (§3). The `trader-skill` repo was re-checked the same day: MIT,
11 skills, last updated 2026-10-14.

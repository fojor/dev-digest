# Spec: Eval Pipeline for DevDigest

Spec ID: eval-pipeline
Status: approved
Approved: 2026-12-09 — "Так, затверджую" (user, in chat, after D10/D11 were applied)
Supersedes: —
Date: 2026-12-09 · Packages: server, client, reviewer-core (consumed unchanged) · Author: spec-creator (with user answers to Q1–Q5 and D6–D8, 2026-12-09)

> Lives at `docs/features/eval-pipeline/spec.md` (repo feature-spec convention), with the design
> references in `docs/features/eval-pipeline/design/`. Scope is cross-module (server, client,
> reviewer-core consumed unchanged, test harness).

Design references (visual intent, not pixel contracts):

| # | Screen | File |
|---|--------|------|
| 01 | FindingCard with "Turn into eval case" | [01](design/01-finding-card-turn-into-eval-case.png) |
| 02 | Eval Dashboard, all agents | [02](design/02-eval-dashboard-all-agents.png) |
| 03 | Eval Dashboard, one agent's runs | [03](design/03-eval-dashboard-agent-runs.png) |
| 04 | Compare runs modal | [04](design/04-compare-runs-modal.png) |
| 05 | Agent editor, Evals tab | [05](design/05-agent-editor-evals-tab.png) |
| 06 | Eval case editor modal | [06](design/06-eval-case-editor-modal.png) |
| 07 | Skill editor, Evals tab | [07](design/07-skill-editor-evals-tab.png) |

## Problem & why

A user who tunes a review agent (system prompt, model, attached skills) today has no way to tell
whether the change made the agent better or worse. The only signal is anecdotal: re-run a review on
some PR and eyeball the findings. Accept / dismiss decisions on findings already encode ground truth
("this was a real issue" / "this was noise"), but they are not reusable.

The eval pipeline turns those decisions into a **frozen regression set** stored in Postgres next to
the source findings, runs the agent's current configuration over that set with the same review
engine and grounding gate as production reviews, scores the output **mechanically** (no LLM judge),
and lets the user compare two runs (configurations) side by side. It is needed now because L06
requires it, and because every later prompt / model / skill change is otherwise unverifiable.

## Goals / Non-goals

- Goal: turn an accepted finding into a `must_find` expectation and a dismissed finding into a
  draft `must_not_flag` expectation, each reviewed by the user before it is saved.
- Goal: view, edit, confirm and delete eval cases per agent.
- Goal: run an agent over a **frozen snapshot** of its confirmed cases and its current config,
  asynchronously, with visible status.
- Goal: report recall, precision, grounding pass rate, invalid-citation count, case pass count,
  cost, model, prompt/config version and dataset version for every run.
- Goal: run history per agent and across agents; comparison of two runs with metric deltas and a
  config diff (system prompt, model, skills), with an explicit warning when datasets differ.
- Goal: a regression alert banner on the per-agent dashboard when the latest full run is worse than
  the previous comparable run (screen 03).
- Goal: a metric trend chart (recall / precision / grounding pass rate per run) with a per-point
  tooltip (model, config version, dataset version, cost, trials) that never connects points from
  different case sets without a visible marker and warning (screen 03).
- Goal: "Run case" — run one case without affecting full-set trends, deltas or the banner
  (screens 05, 06); and "Run on save" — an opt-in toggle that starts such a run after a successful
  save (screen 06).
- Goal: "Promote vN" — make the configuration measured by a chosen run the agent's current
  configuration again, as a new version, from the Compare modal (screen 04).
- Goal: eval cases and runs owned by a skill, on the skill's Evals tab (screen 07).
- Goal: a hermetic test suite (`pnpm verify:l06`) proving scoring, snapshot freezing, contract
  parity, and prompt sensitivity without any model call.
- Non-goal: LLM-as-judge of any kind. If explanation quality is ever scored, it is a separate
  metric and never part of mechanical recall/precision.
- Non-goal: Case Editor for hand-pasted diffs / manually chosen anchors for incidents the agent
  never produced (optional extra; future). In v1 cases originate only from findings. Editing the
  expectations of an existing case IS in scope. The "New eval case" button in screens 05/07
  belongs to the Case Editor and is not shown in v1.
- Non-goal: dismissing or snoozing the regression banner; chart time windows other than those in
  AC-63.
- Non-goal: rolling back skill bodies when promoting an agent run (AC-72), or any field the run did
  not freeze (AC-71).
- Non-goal: running a skill's cases on several agents at once; a skill run uses one host agent
  (AC-77).
- Non-goal: moving or copying a case between owners after it is created.
- Non-goal: multiple trials per case / variance estimation. Each run executes every case once
  (`trials = 1` is recorded so the field exists for later).
- Non-goal: the Claude Code skill-eval harness (`evals/skills/<skill>/`) and the git-push hard-gate
  hook — a separate developer-tooling track, not this product feature.
- Non-goal: cancelling a running eval run.

## User stories

- US-1: As an agent author, I want to turn an accepted finding into an eval case, so that the agent
  is held to finding that issue again.
- US-2: As an agent author, I want a dismissed finding to become a draft "must not flag" case that I
  confirm, so that known noise is penalised without me committing to it blindly.
- US-3: As an agent author, I want to review and edit a case's expectation (file, line range,
  kind, labels) before and after saving, so that the anchor is correct.
- US-4: As an agent author, I want to run my agent on a frozen case set, so that results are
  reproducible and not affected by later edits.
- US-5: As an agent author, I want to see recall, precision, grounding pass rate and the count of
  invalid citations for a run, so that I can judge quality.
- US-6: As an agent author, I want run history and a comparison of two runs, so that I can see
  whether a prompt / model / skill change helped.
- US-7: As an agent author, I want every run to show model, prompt/config version, dataset version
  and cost, so that I know exactly what was measured and what it cost.
- US-8: As a workspace user, I want an Eval Dashboard in the sidebar listing recent runs across
  agents with their status, so that I can spot regressions without opening each agent.
- US-9: As the course reviewer, I want a hermetic `pnpm verify:l06` that proves scoring, freezing
  and sensitivity without calling a model, so that the homework is verifiable offline.
- US-10: As an agent author, I want a banner that tells me when my latest run regressed, so that I
  notice a bad change without reading every number.
- US-11: As an agent author, I want a trend chart of my runs with full run context on hover, so that
  I can see direction over time without being misled by case-set changes.
- US-12: As an agent author, I want to run one case on its own, optionally right after saving it,
  so that I can check a new or edited case quickly and cheaply.
- US-13: As an agent author, I want to promote the configuration of a better run, so that I can
  roll back a prompt / model / skill-set change that made the agent worse.
- US-14: As a skill author, I want eval cases and runs for a skill on its own page, so that I can
  tell whether editing the skill improved or degraded what it catches.

## Definitions

- **Case** — one frozen review input plus one or more expectations, owned by exactly one *owner*:
  an agent or a skill.
- **Run scope** — `full` (all confirmed cases of the owner) or `single_case` (one case, draft or
  confirmed). Only full runs feed metric cards, deltas, trends, sparklines, the banner, dashboard
  cards, Compare and Promote.
- **Host agent** (skill-owned cases) — the agent whose provider, model, system prompt and strategy
  run a skill's cases, with that skill as the only attached skill.
- **Case input snapshot** — captured once when the case is created and never re-fetched: the
  unified diff (see AC-4), the list of files in it, and PR meta (repo full name, PR number, title,
  body, base ref, head SHA at capture time, source review id, source finding id).
- **Expectation** — `{ kind: must_find | must_not_flag, file, start_line, end_line }` plus
  optional descriptive labels (`severity`, `category`, `title`, `note`) that are **displayed but
  never scored**. Lines are new-side line numbers in the case's frozen diff.
- **Case status** — `draft` (excluded from runs) or `confirmed` (included in runs).
- **Dataset** — the owner's `confirmed` cases at the moment a full run starts; for a single-case
  run, that one case.
- **Dataset version** — a deterministic content fingerprint of the dataset: derived from the sorted
  case ids and, per case, its input snapshot and expectations. Displayed as a short hash plus the
  case count (e.g. `ds-3f9a1c · 8 cases`). Two runs are *comparable* iff their dataset versions are
  equal. Any create / edit / confirm / delete of a confirmed case changes it.
- **Config version** — what the run measured: the agent's version number `vN` (existing agent
  versioning) **plus** a config fingerprint over provider, model, system prompt, strategy, and the
  ordered list of enabled skills with each skill's version. Displayed as `vN`; if two runs share `vN`
  but differ in fingerprint (e.g. a skill body was edited, which does not bump the agent version),
  the UI marks it `vN*` with a tooltip "skills changed since vN".
- **Skill config version** — the skill's version `sN` plus a fingerprint over the skill body at
  `sN`, the host agent id and the host agent's config fingerprint. Displayed as `sN`; `sN*` with
  tooltip "host agent changed" when two runs share `sN` but differ in fingerprint.
- **Prompt version** in the brief = the config version above (agent) or the skill config version
  (skill).

## Acceptance criteria (EARS)

### Case creation from a finding

- AC-1: WHERE a finding has been accepted or dismissed and belongs to a review produced by an
  agent, the FindingCard **shall** show a "Turn into eval case" action next to Accept / Dismiss /
  Learn / Reply.   _(observable: component test renders the button for accepted and dismissed
  findings; screen 01)_
- AC-2: IF a finding is neither accepted nor dismissed, or its review has no producing agent, THEN
  the "Turn into eval case" action **shall** be disabled with an explanatory tooltip ("Accept or
  dismiss first" / "No agent for this review").   _(observable: component test)_
- AC-3: WHEN the user activates "Turn into eval case", the system **shall** open the eval case
  modal pre-filled with a name derived from the finding title, the captured input snapshot, and one
  expectation (`must_find` for an accepted finding, `must_not_flag` for a dismissed one) anchored to
  the finding's file, start_line and end_line, **without persisting anything** until the user
  saves.   _(observable: no eval case row exists after opening and cancelling; API/UI test)_
- AC-4: WHEN a case input snapshot is captured from a finding, the system **shall** freeze the
  diff of the finding's PR as it is available at capture time, restricted to the hunks of the
  finding's file plus any files cited in the finding's evidence, and store it with the case; later
  pushes to the PR **shall not** change the stored snapshot.   _(observable: integration/unit test
  mutates PR files after capture and the case input is unchanged)_
  [Confirmed by the user on 2026-12-09 — see Resolved decisions D1.]
- AC-5: WHEN the user saves a case created from an accepted finding, the system **shall** persist
  it with status `confirmed` and a link to the source finding.   _(observable: API test)_
- AC-6: WHEN the user saves a case created from a dismissed finding, the system **shall** persist
  it with status `draft`, and the case **shall** be excluded from runs until the user confirms
  it.   _(observable: API test — a run started before confirm does not include the case)_
- AC-7: WHEN the user confirms a draft case, the system **shall** set its status to `confirmed`
  and it **shall** be included in every run started afterwards.   _(observable: API test)_
- AC-8: IF a finding already has an eval case linked to it, THEN the action **shall** read "Open
  eval case" and open that case instead of creating a duplicate, and the create operation **shall**
  reject a second case for the same finding with a conflict error.   _(observable: API test 409;
  component test)_

### Viewing and editing cases

- AC-9: The agent editor **shall** have an "Evals" tab listing the agent's cases, each with name,
  status (passed / failed / errored / never run / draft), the text "expected N finding(s), got M"
  from the case's latest result in any completed run (full or single-case), and a severity · category chip from its first `must_find` label
  (or "no must_find" when it has none).   _(observable: component test; screen 05)_
- AC-10: WHEN the user opens a case, the system **shall** show its name, the read-only input
  snapshot in Diff / Files / PR meta tabs, and the expectations as editable JSON with live
  validation, and the last-run result for that case when one exists.   _(observable: component
  test; screen 06)_
- AC-11: IF the edited expectation JSON is malformed, has `start_line > end_line`, references a
  file not present in the case's frozen diff, or has a range that intersects no hunk of that file,
  THEN the system **shall** block Save and show the specific validation error next to the
  editor.   _(observable: client unit test and server 422 test — both sides validate)_
- AC-12: IF a `must_find` and a `must_not_flag` expectation of the same case overlap on the same
  file, THEN the system **shall** reject the save as contradictory.   _(observable: API 422 test)_
- AC-13: The case input snapshot **shall** be immutable through the API; only name, notes,
  expectations and status are editable.   _(observable: API test — a payload changing the diff is
  rejected or ignored)_
- AC-14: WHEN the user deletes a case (after a confirmation dialog), the system **shall** remove
  it from future runs and **shall not** alter any past run's stored results.   _(observable: API
  test — past run detail unchanged after delete)_

### Running evals

- AC-15: WHEN the user starts an eval run for an agent ("Run all evals" in the Evals tab, "Run
  eval" on the per-agent dashboard), the system **shall** create a run in status `queued`, return it
  immediately, and execute it in the background.   _(observable: API test — POST returns 202 with
  run id and status)_
- AC-16: WHEN a run starts, the system **shall** freeze into the run (a) a copy of every confirmed
  case's input snapshot and expectations, (b) the dataset version, and (c) the agent config
  snapshot (provider, model, system prompt, strategy, enabled skills with versions, agent version
  number, config fingerprint).   _(observable: run detail exposes all three)_
- AC-17: WHILE a run is `queued` or `running`, edits, confirmations or deletions of cases and edits
  of the agent config **shall not** change the cases, expectations or config that run uses or
  scores against.   _(observable: hermetic test edits a case mid-run; the run's results use the
  original expectation)_
- AC-18: The system **shall** execute each frozen case with the same review engine and the same
  mandatory citation-grounding gate used by production reviews, giving the engine only the frozen
  diff, the frozen PR title/body and the frozen agent config (system prompt, model, strategy, skill
  bodies at their snapshotted versions); it **shall not** add memory, project documents,
  repo-intel context or derived PR intent.   _(observable: unit test inspects the engine input)_
  [Confirmed by the user on 2026-12-09 — see Resolved decisions D3.]
- AC-19: IF an agent has zero confirmed cases, THEN starting a run **shall** be rejected with a
  clear error ("No confirmed eval cases") and no run is created.   _(observable: API 4xx test)_
- AC-20: IF a full run for the same owner is already `queued` or `running`, THEN a new full-run
  request **shall** be rejected with a conflict error carrying the active run's id; single-case
  runs **shall not** count toward this rule (AC-54, D7).   _(observable: API 409 test)_
- AC-21: Run status **shall** follow `queued → running → completed | failed`; `completed` means
  every case was attempted (some may have errored), `failed` means the run could not proceed (e.g.
  config unreadable, every case errored, or the server restarted mid-run). A run whose owner (agent
  or skill) is deleted does not become `failed`: it is deleted with its owner (A6, AC-81, D11).
  _(observable: state-machine unit test)_
- AC-22: IF the engine throws or times out on a case (provider error, structured-output failure,
  per-case timeout of 120 s), THEN the system **shall** record that case as `errored` with the
  reason, continue with the remaining cases, count the case as not passed, count its `must_find`
  expectations as missed for recall, and show the run's errored-case count.   _(observable:
  hermetic test with a provider stub that throws on one case)_
- AC-23: IF the server restarts while a run is `queued` or `running`, THEN on the next startup the
  system **shall** mark that run `failed` with reason "interrupted".   _(observable: unit test of the
  startup reaper path)_
- AC-24: WHERE the user clicks "Run all agents" on the Eval Dashboard, the system **shall** start
  one run per enabled agent that has at least one confirmed case and no active full run, and report which
  agents were started and which were skipped and why.   _(observable: API test)_

### Scoring (mechanical, no LLM)

- AC-25: The system **shall** score every case result by a deterministic pure function of (frozen
  expectations, grounded findings, dropped findings) that makes **no** LLM or network call.
  _(observable: test passes an LLM stub that fails on any call into the scorer; and the scorer has
  no LLM dependency in its inputs)_
- AC-26: The system **shall** treat a grounded finding as matching an expectation iff the finding's
  `file` equals the expectation's `file` (exact, case-sensitive, after stripping a leading `./`
  or `a/`/`b/` prefix) AND the closed ranges `[start_line, end_line]` of both overlap by at least
  one line (reversed ranges normalised). Severity, category, title and rationale **shall not**
  affect matching.   _(observable: scorer unit tests: same file + overlap = match; same file,
  adjacent but not overlapping = no match; other file = no match)_
- AC-27: The system **shall** assign matches one-to-one per case: each `must_find` is satisfied by
  at most one finding and each finding satisfies at most one `must_find`, choosing deterministically
  by largest overlap, then smallest start-line distance, then the finding's position in the output.
  _(observable: scorer unit test with two findings on one expectation and one finding spanning two
  expectations)_
- AC-28: The system **shall** classify every grounded finding in a case result as exactly one of:
  `tp` (matched a `must_find`), `duplicate` (overlaps an already-matched `must_find`; neither TP nor
  FP), `fp_must_not_flag` (overlaps a `must_not_flag` anchor), or `fp_unlabelled` (matches no
  expectation).   _(observable: scorer unit test covering all four)_
- AC-29: The system **shall** compute run recall = Σ matched `must_find` / Σ `must_find` across all
  frozen cases (errored cases contribute their `must_find` to the denominator only); when the
  denominator is 0, recall **shall** be `null` and shown as "—".   _(observable: scorer unit test)_
- AC-30: The system **shall** compute run precision = Σ tp / (Σ tp + Σ fp_must_not_flag + Σ
  fp_unlabelled) across all case results; when the denominator is 0, precision **shall** be `null`
  and shown as "—".   _(observable: scorer unit test — adding a finding on a `must_not_flag` anchor
  lowers precision)_
  [Confirmed by the user on 2026-12-09 — see Resolved decisions D2.]
- AC-31: The system **shall** compute grounding pass rate = Σ grounded findings / Σ (grounded +
  dropped) findings across all case results, and invalid-citation count = Σ dropped findings; dropped
  findings **shall not** count toward recall or precision. When no findings were produced at all,
  the pass rate **shall** be `null`.   _(observable: scorer unit test using the engine's
  kept/dropped split)_
- AC-32: The system **shall** mark a case `passed` iff it did not error, every `must_find` in it is
  matched, and no finding is `fp_must_not_flag`; `fp_unlabelled` and `duplicate` findings **shall
  not** fail a case. The run's pass count is "passed / total frozen cases".   _(observable: scorer
  unit test)_
- AC-33: The system **shall** persist, per case result: the case id and frozen name, status
  (passed / failed / errored), the grounded findings, the dropped findings with reasons, the
  per-finding classification, matched/missed expectations, duration, tokens and cost.
  _(observable: run detail API returns them)_

### Results, history and comparison

- AC-34: The system **shall** show, for every run, its status, start time, duration, model, config
  version (`vN` / `vN*`), dataset version and case count, recall, precision, grounding pass rate,
  invalid-citation count, pass count, errored-case count and total cost.   _(observable: component
  test of runs table + run summary; screens 03, 05)_
- AC-35: The system **shall** compute run cost as the sum of per-case LLM cost; IF any case's cost
  is unknown, THEN the cost **shall** be shown as a lower bound with a "partial" marker rather than
  as a precise figure.   _(observable: unit test of aggregation)_
- AC-36: The Evals tab and per-agent dashboard **shall** show metric cards for the agent's latest
  completed run, each with a delta against the previous completed run **with the same dataset
  version**; IF no such previous run exists, THEN the delta **shall** be omitted with the hint "no
  comparable previous run".   _(observable: component test)_
- AC-37: WHEN the user selects exactly two runs of the same agent and clicks Compare, the system
  **shall** show for both runs recall, precision, grounding pass rate, invalid citations, pass
  count and cost with deltas (older → newer), plus a config diff: system prompt line diff, model /
  provider / strategy change, and skills added / removed / version-changed.   _(observable:
  component test; screen 04)_
- AC-38: IF two compared runs have different dataset versions, THEN the comparison **shall** show a
  prominent warning "Different case sets — metrics are not directly comparable" listing the number
  of cases added, removed and changed between the two snapshots, and the deltas **shall** be
  visually de-emphasised.   _(observable: component test)_
- AC-39: IF the user tries to compare runs of two different owners, selects a single-case run, or
  selects other than two runs, THEN the Compare action **shall** be disabled.   _(observable: component test)_
- AC-40: The comparison per-case view **shall** list cases whose status changed between the two
  runs (e.g. passed → failed) when the datasets are equal.   _(observable: component test)_

### Eval Dashboard

- AC-41: The left sidebar **shall** contain an "Eval Dashboard" entry under Skills Lab that opens a
  workspace-wide page.   _(observable: component test; screen 02)_
- AC-42: The Eval Dashboard **shall** show one card per agent that has eval cases (agent name,
  model, last run's config version, time, pass count, and recall / precision / grounding of the
  last completed run), and a table of the 20 most recent runs across agents with status (queued /
  running / completed / failed), version, metrics and pass count.   _(observable: component test)_
- AC-43: WHILE any listed run is `queued` or `running`, the dashboard and Evals tab **shall**
  refresh run status at least every 5 seconds and stop polling when none is active.
  _(observable: component test with fake timers)_
- AC-44: WHEN the user opens an agent card, the system **shall** show that agent's runs (newest
  first) with checkboxes for selecting two runs to compare.   _(observable: component test; screen
  03)_

### Verification harness

- AC-45: The server package **shall** expose a `verify:l06` script that runs the L06 test set via
  vitest and passes with no network access and no model credentials.   _(observable: `cd server &&
  pnpm verify:l06` green offline)_
- AC-46: The L06 test set **shall** include a test proving the eval-related Zod contracts in the
  server and client vendored copies are identical.   _(observable: test fails if one copy is edited)_
- AC-47: The L06 test set **shall** include a hermetic sensitivity test that runs the same frozen
  dataset (≥ 8 cases) through three configs — baseline prompt, modified prompt, deliberately bad
  prompt — using a deterministic fake provider whose output depends on the system prompt, and asserts
  that the bad prompt yields strictly lower recall than the baseline and that at least one metric
  differs between baseline and modified.   _(observable: test output)_
- AC-48: WHERE Docker is available, the L06 test set **shall** include an integration test that
  applies migrations and exercises the eval case and eval run routes; WHERE Docker is unavailable,
  that test **shall** be skipped, not failed.   _(observable: test run with and without Docker)_

### Homework dataset

- AC-49: The delivered dataset for at least one agent **shall** contain ≥ 8 confirmed cases, of
  which ≥ 2 contain a `must_not_flag` expectation and ≥ 5 contain a `must_find` expectation.
  _(observable: Evals tab shows ≥ 8 confirmed cases)_

### Single-case runs ("Run case", "Run on save")

- AC-50: WHEN the user clicks "Run case" on a case row or in the case modal, the system **shall**
  create a run with scope `single_case` that freezes that one case (draft or confirmed) and the
  owner's config as AC-16 / AC-79 do, execute it asynchronously, and score it with the full-run
  rules.   _(observable: API test — 202, scope `single_case`, case count 1)_
- AC-51: IF the case modal has unsaved edits, THEN "Run case" **shall** be disabled with the tooltip
  "Save changes first".   _(observable: component test)_
- AC-52: The system **shall** list single-case runs in the owner's history labelled "single case ·
  <case name>" and **shall** exclude them from metric cards and deltas, the trend chart,
  sparklines, the regression banner, Eval Dashboard cards, Compare and Promote.
  _(observable: aggregation unit test + component test)_
- AC-53: WHEN a single-case run completes, the case row and modal **shall** show its outcome as the
  case's latest result with "expected N, got M", duration and cost.   _(observable: component
  test; screen 06)_
- AC-54: WHEN a single-case run is requested while a full run of the same owner is `queued` or
  `running`, or a full run is requested while single-case runs are active, the system **shall**
  start the new run immediately and run both independently.   _(observable: API test — both 202,
  both complete)_
- AC-55: IF a single-case run of the same case is already `queued` or `running`, THEN a new
  single-case request for that case **shall** be rejected with a conflict error carrying the active
  run's id; single-case runs of different cases **shall** be allowed to overlap.
  _(observable: API 409 test)_
- AC-56: WHERE the "Run on save" toggle is on, WHEN a create or update of the case succeeds, the
  system **shall** start a single-case run of the saved case and show its progress in the modal's
  last-run area.   _(observable: component test)_
- AC-57: IF a save fails validation (AC-11, AC-12) or is rejected by the server, THEN the system
  **shall not** start a run, whatever the toggle state.   _(observable: component test)_
- AC-58: IF a single-case run of the case is already active when a save with "Run on save" succeeds,
  THEN the system **shall** keep the save and show "A run of this case is already in progress"
  instead of starting another run.   _(observable: component test)_
- AC-59: The "Run on save" toggle **shall** default to off, remember its last state per browser, and
  apply to draft and confirmed cases alike without changing their status.   _(observable:
  component test)_

### Regression banner

- AC-60: WHEN an owner's latest completed full run has a previous completed full run with the same
  dataset version, and recall, precision or grounding pass rate dropped by ≥ 2 percentage points or
  ≥ 1 case went from passed to failed/errored, the per-owner dashboard **shall** show a warning
  banner naming each regressed metric with its drop in points, the number of newly failing cases,
  the config versions of both runs, and a "Compare" action that opens AC-37 for those runs.
  _(observable: pure-policy unit test + component test; screen 03)_
- AC-61: WHILE the banner is shown, it **shall** also name the metrics that improved by ≥ 2
  percentage points in the same comparison.   _(observable: component test)_
- AC-62: IF there is no previous completed full run with the same dataset version, or a metric is
  `null` on either side, THEN that metric **shall not** trigger the banner, and no banner **shall**
  be shown when nothing triggers it.   _(observable: pure-policy unit test)_

### Metric trend chart

- AC-63: The per-owner dashboard **shall** show a trend chart with one point per completed full run
  in the selected window (7 / 30 / 90 days, default 30), oldest left, with recall, precision and
  grounding pass rate on a 0–1 scale; the same window **shall** filter the runs table.
  _(observable: component test; screen 03)_
- AC-64: WHEN the user hovers or keyboard-focuses a point, the chart **shall** show a tooltip with
  run time, model, config version (`vN`/`vN*` or `sN`/`sN*`), dataset version and case count, cost
  (with "partial" when applicable), trials, and the three metric values.   _(observable:
  component test)_
- AC-65: IF two consecutive points have different dataset versions, THEN the chart **shall not**
  connect them, **shall** draw a vertical marker labelled "Case set changed" between them, and the
  later point's tooltip **shall** say "Different case set from previous run — not directly
  comparable".   _(observable: series-segmentation unit test + component test)_
- AC-66: IF a metric is `null` for a run, THEN that series **shall** show a gap at that run, never a
  zero.   _(observable: unit test)_
- AC-67: IF the window contains fewer than two completed full runs, THEN the chart **shall** show
  the available point, or the empty state "No eval runs in this period" with a "Run eval" action,
  plus the hint "Run evals at least twice to see a trend".   _(observable: component test)_
- AC-68: Sparklines on metric cards and Eval Dashboard cards **shall** plot only the owner's most
  recent completed full runs (at most 10) that share the latest full run's dataset version.
  _(observable: unit test)_

### Promote

- AC-69: WHERE a compared run is a completed full agent run whose config fingerprint differs from
  the agent's current config, the Compare modal **shall** offer "Promote vN" for that run; WHERE it
  equals the current config, the modal **shall** show "Current config" instead.   _(observable:
  component test; screen 04)_
- AC-70: WHEN the user confirms Promote in a dialog showing the diff between the run's frozen config
  and the agent's current config, the system **shall** create a new agent version vM+1 (M = latest)
  whose provider, model, system prompt, strategy and enabled-skill set and order equal the run's
  frozen values, noted "Promoted from vN".   _(observable: API test — version incremented,
  snapshot equals the run's frozen config)_
- AC-71: Promote **shall not** change name, description, CI fail-on, repo-intel, output schema or
  the enabled flag, and **shall not** modify or delete any earlier agent version, eval run or eval
  case.   _(observable: API test — history unchanged except the appended version)_
- AC-72: IF a skill in the promoted run has since been deleted, or its current version differs from
  the one the run used, THEN the dialog **shall** list it as "deleted — will be omitted" or "now sK,
  run used sJ — skill body not rolled back", and Promote **shall** link only skills that still
  exist.   _(observable: API test + component test)_
- AC-73: WHEN a promote completes, the agent's Evals tab and dashboard **shall** label the new
  version "vM+1 · promoted from vN", and its next full run **shall** have the same fingerprint as the
  promoted run when no skill body changed.   _(observable: component test + fingerprint unit test)_
- AC-74: WHERE the compared runs belong to a skill, "Promote sN" **shall** restore the skill body
  used by that run as a new skill version through the existing skill restore, with its existing
  note "Restored from v<N>" where N is the restored skill version (D10), and **shall not** change
  the host agent.   _(observable: API test)_

### Skill-owned evals

- AC-75: The skill page **shall** have an "Evals" tab with the same case list, statuses, Run case,
  Run on save, Run all evals, metric cards, run history, Compare, banner and trend chart as an
  agent's, scoped to the skill.   _(observable: component test; screen 07)_
- AC-76: WHEN the user turns a finding into an eval case and the finding is attributed to a skill,
  the modal **shall** offer an owner choice: the review's agent (default) or the attributed skill.
  _(observable: component test)_
- AC-77: Each skill **shall** have one host agent for evals, chosen on its Evals tab from the
  workspace's agents, defaulting to the first agent by name that links the skill.
  _(observable: component test + API test)_
- AC-78: IF a skill has no host agent (none chosen and no agent links it, or the chosen agent was
  deleted), THEN starting a skill run **shall** be rejected with "Pick a host agent" and no run is
  created.   _(observable: API 4xx test)_
- AC-79: WHEN a skill run starts, the system **shall** freeze the case(s), the dataset version and
  a skill config snapshot (skill id, version, body; host agent id, name, version, provider, model,
  system prompt, strategy; fingerprint), and execute with the host agent's frozen config and only
  that skill's body attached.   _(observable: unit test inspects the engine input — no other
  skills)_
- AC-80: The Eval Dashboard **shall** show a "Skills" section with one card per skill that has eval
  cases (name, host model, last run's `sN`, pass count, metrics), the recent-runs table **shall**
  include skill runs labelled "skill", and "Run all agents" **shall not** start skill runs.
  _(observable: component test + API test)_
- AC-81: WHEN a skill is deleted, the system **shall** delete its eval cases and runs, including any
  `queued` or `running` run, and an active run **shall** stop without writing further results, so
  no run of the deleted skill remains (D11).   _(observable: API test)_

### Verification of the additions

- AC-82: The L06 test set **shall** include hermetic unit tests for the banner rule (AC-60–AC-62),
  trend segmentation (AC-65, AC-66), single-case freezing, exclusion and concurrency (AC-50,
  AC-52, AC-54, AC-55), Promote producing a new version equal to the run's config with history
  unchanged (AC-70, AC-71), and skill-run composition (AC-79).   _(observable: `pnpm verify:l06`)_

## Scoring rule — limitations (must be shown in docs / tooltip)

The file + overlapping-range rule is cheap, deterministic and explainable, but it is a proxy:

1. **Location, not meaning.** A finding about a *different* problem on an overlapping line counts as
   a match; recall can be overstated. Labels (severity / category / title) are not scored.
2. **Wide ranges are lenient.** An expectation spanning 40 lines matches almost any finding in
   that block; a finding spanning a whole function can match unrelated anchors. Authors should keep
   anchors tight.
3. **Renames.** Paths are compared on the new-side path of the frozen diff. A finding citing the old
   path of a renamed file is dropped by grounding and never matches.
4. **Line drift.** Inside a frozen case lines cannot drift. But if a case is re-created from a later
   review of the same PR, anchors may differ by a few lines and no longer overlap; there is no fuzzy
   tolerance in v1.
5. **One finding, several anchors.** One-to-one assignment (AC-27) means one broad finding satisfies
   only one `must_find`; the others count as missed even if the text covers them.
6. **Multi-hunk / multi-file issues.** One expectation is one contiguous range in one file. An issue
   spread over hunks or files must be expressed as several expectations (all required) or one wide
   range (see 2). Full-file finding kinds (secret leak, trifecta, phantom, hook) are grounded by file
   presence only, but are still *matched* by range.
7. **Unlabelled findings** (they count as FP — decision D2): a real issue that nobody labelled
   lowers precision. Remedy: add it as a `must_find` to the case.
8. **Errored cases** count as misses (AC-22), so provider flakiness lowers recall; the errored-case
   count is shown so the user can tell flakiness from regression.
9. **Single trial.** LLM output is non-deterministic; a ±1 case swing between two runs may be noise.

## Edge cases

- Finding neither accepted nor dismissed → AC-2.
- Review has no agent (summary review, legacy row) → AC-2.
- Finding both accepted and dismissed (both timestamps set) → the most recent action decides the
  expectation kind; the user can change it in the modal (AC-3, AC-10).
- PR received new commits after the review, so the finding's range no longer intersects the current
  diff → modal shows the validation error from AC-11 and Save is blocked until the anchor is fixed.
- PR diff unavailable (no clone and no stored patches for that file) → the modal shows "Cannot
  capture diff for this file" and Save is disabled → AC-11 (file not present in frozen diff).
- Finding's file is binary or has no hunks → same as above → AC-11.
- Captured diff exceeds 200 KB → capture refused with an explanatory error → Non-functional (size
  cap) / AC-11.
- Same finding turned into a case twice → AC-8.
- Two findings from the same PR turned into two cases → two independent cases, each with its own
  snapshot → accepted: no special handling.
- Draft `must_not_flag` never confirmed → stays out of runs → AC-6.
- Contradictory expectations in one case → AC-12.
- Expectation range outside every hunk → AC-11.
- Case edited / deleted while a run uses it → AC-14, AC-17.
- Agent config edited while a run is running → AC-17.
- Agent deleted → its cases and runs are deleted with it, including an active run, which stops
  without writing further results → AC-21, A6, D11.
- Agent disabled → runs can still be started from its Evals tab; "Run all agents" skips it → AC-24.
- Zero confirmed cases → AC-19.
- Concurrent start for the same agent → AC-20.
- Provider error / timeout on one case → AC-22. On every case → run `failed` → AC-21.
- Server restart mid-run → AC-23.
- Model returns findings outside the diff → dropped by grounding, counted as invalid citations →
  AC-31.
- Model returns zero findings → recall drops, precision `null` if no TP/FP → AC-29, AC-30.
- Model returns two findings on the same anchor → one `tp`, one `duplicate` → AC-27, AC-28.
- Unknown model price → cost "partial" → AC-35.
- Comparing runs with different dataset versions → AC-38. Different agents → AC-39.
- Case input contains a real secret (as in the "stripe-key-leak" example) → stored as already
  stored in PR files; never logged → Untrusted inputs / Non-functional.
- PR body contains prompt-injection text → wrapped as untrusted by the engine → Untrusted inputs.
- Very large run history → lists capped (20 on the workspace dashboard, 50 per agent, newest
  first) → AC-42, Non-functional.
- Skill linked to the agent is edited between two runs without changing the agent version →
  `vN*` marker and skill version diff → Definitions, AC-37.
- "Run case" while a full run is active (or the reverse) → both run → AC-54.
- "Run case" twice on the same case → AC-55. Different cases in parallel → allowed → AC-55.
- "Run case" with unsaved edits → disabled → AC-51.
- "Run on save" with invalid JSON → nothing saved, no run → AC-57.
- "Run on save" while a run of that case is active → save kept, no second run → AC-58.
- "Run case" / "Run on save" on a draft → allowed, stays draft, counts nowhere → AC-52, AC-59.
- Case deleted while its single-case run is running → finishes on its frozen copy → AC-14, AC-17.
- Regression across a dataset change → no banner; chart marker shown → AC-62, AC-65.
- Previous run `failed` → never the comparison base → AC-60.
- Every run in the window has a different dataset → isolated points with markers → AC-65.
- A metric is `null` → gap, never a banner trigger → AC-62, AC-66.
- Promote of a run equal to the current config → "Current config", no action → AC-69.
- Promote when a skill was deleted or its body changed → AC-72.
- Promote while a full run is active → that run keeps its frozen config → AC-17.
- Agent config edited between opening Compare and confirming Promote → Promote still writes the run's
  frozen fields as a new version; nothing is lost because history is append-only → accepted: no
  extra handling.
- Skill with no host agent / host agent deleted → AC-78; past skill runs unchanged → AC-14, AC-17.
- Host agent reconfigured between two skill runs → `sN*` → Definitions.
- Skill deleted → AC-81.
- Finding attributed to a skill → owner choice → AC-76.

## Non-functional

- **No model in tests:** `pnpm verify:l06` performs zero network calls and needs no API keys; any
  attempt to reach a real provider fails the suite.
- **Scoring performance:** scoring a run of 100 cases with up to 50 findings each completes in
  < 100 ms on a developer laptop (pure function, measured in a unit test with a generous margin).
- **API latency:** list endpoints (cases, runs, dashboard) respond p95 < 300 ms with 500 runs and
  200 cases in the workspace; run start responds < 500 ms (work is asynchronous).
- **Per-case timeout:** 120 s; overall run has no hard cap but reports progress (`n / total`).
- **Size cap:** a captured case diff is at most 200 KB; a case has at most 20 expectations.
- **Security:** every eval route is workspace-scoped through the request context; a case, run or
  finding from another workspace yields 404. Request bodies are schema-validated; expectation JSON
  is parsed with the shared schema at the boundary (422 on failure). Diff and PR text are rendered
  as plain text in the UI (never as HTML). Case diffs and PR bodies are never written to logs.
- **Cost guard:** the run start confirmation in the UI shows the number of cases that will hit the
  model; no automatic or scheduled runs exist in v1.
- **Accessibility:** new UI meets WCAG 2.1 AA: modals trap focus and close on Escape, all actions
  are keyboard reachable, and pass / fail / errored / draft status is conveyed by icon + text, not
  colour alone. Trend-chart points are keyboard-focusable, the tooltip opens on focus, and every
  charted value is also in the runs table.

## Cross-module interactions

Modules involved: **client** (FindingCard, AgentEditor Evals tab, Eval Dashboard, compare modal),
**server** (a new eval capability plus reads from reviews/findings, PRs, agents, skills, which also creates agent versions (Promote) and skill versions (Promote sN, via
skill restore)), and
**reviewer-core** (consumed unchanged: review engine + grounding gate). Shared Zod contracts are
vendored in both server and client and must stay identical.

```mermaid
sequenceDiagram
    participant UI as client
    participant API as server (eval)
    participant DB as Postgres
    participant Eng as reviewer-core
    participant LLM as LLM provider (injected)

    UI->>API: preview case from finding
    API->>DB: read finding, review, agent, PR diff source
    API-->>UI: draft case (not persisted)
    UI->>API: save case (draft | confirmed)
    API->>DB: insert case with frozen input snapshot

    UI->>API: start eval run for agent
    API->>DB: freeze confirmed cases + config snapshot + dataset version
    API-->>UI: 202 run {status: queued}
    loop each frozen case (background)
        API->>Eng: review(frozen diff, frozen PR meta, frozen config)
        Eng->>LLM: structured review call(s)
        LLM-->>Eng: raw findings
        Eng-->>API: grounded findings + dropped findings + usage
        API->>API: score (pure, no LLM)
        API->>DB: store case result
    end
    API->>DB: aggregate metrics, status completed | failed
    UI->>API: poll run status / fetch run detail / compare
```

```mermaid
stateDiagram-v2
    [*] --> queued: start accepted
    queued --> running: worker picks up
    running --> completed: all cases attempted
    running --> failed: all cases errored
    queued --> failed: interrupted (restart)
    running --> failed: interrupted (restart)
    queued --> [*]: owner deleted (run deleted)
    running --> [*]: owner deleted (run deleted)
    completed --> [*]
    failed --> [*]
```

Failure contract:
- Engine / provider failure on a case is contained to that case (AC-22); it never fails the API
  process (background work records its own failure).
- The grounding gate is never bypassed for eval runs; eval scoring consumes its kept/dropped split.
- Case capture failures (no diff, too large, anchor invalid) are returned to the UI as validation
  errors; nothing is persisted.
- Reads of reviews / findings / agents / skills go through those capabilities' existing
  interfaces, not their internals (plan decides the ports).

## Contracts

Shapes only; names are indicative. All transport fields are `snake_case`; error bodies follow the
existing `{ error: { code, message, details } }` convention; lists are plain arrays. The existing
`EvalCase`, `EvalRun`, `EvalCaseInput`, `EvalRunRecord`, `EvalDashboard` shapes in the shared
contracts are per-case/legacy and **must be evolved** to the run-level model below (plan decides
whether to extend or replace; both vendored copies change together).

**EvalExpectation**
- `kind`: `must_find | must_not_flag` (required)
- `file`: string (required), `start_line`, `end_line`: int ≥ 1 (required, start ≤ end)
- `severity?`, `category?`, `title?`, `note?`: descriptive only, never scored

**EvalCase** (server → client)
- `id`, `owner_kind` (`agent | skill`), `owner_id`, `name`, `status`: `draft | confirmed`
- `input`: `{ diff: string, files: string[], meta: { repo, pr_number, title, body?, base, head_sha,
  source_review_id?, source_finding_id? } }` (read-only after creation)
- `expectations`: EvalExpectation[] (1..20)
- `notes?`, `created_at`, `updated_at`
- `last_result?`: `{ run_id, status: passed | failed | errored, expected_count, got_count }`

**EvalCaseDraft** (preview from finding; server → client) — same as EvalCase minus `id`,
timestamps and `last_result`, plus `warnings: string[]`.

**EvalCaseCreate / EvalCaseUpdate** (client → server) — create: `name`, `status`, `input` (from the
draft), `expectations`, `notes?`, `source_finding_id?`, `owner_kind`, `owner_id` (from the
modal's owner choice, AC-76); update: `name?`, `expectations?`,
`notes?`, `status?` (only `draft → confirmed` allowed).

**EvalRun** (server → client)
- `id`, `owner_kind`: `agent | skill`, `owner_id`, `scope`: `full | single_case`, `case_id?`
  (single_case only), `status`: `queued | running | completed | failed`, `error?`
- `started_at`, `finished_at?`, `duration_ms?`, `progress`: `{ done, total }`
- `dataset`: `{ version, case_count }`
- `config`: `{ agent_version, fingerprint, provider, model, strategy, system_prompt,
  skills: { id, name, version }[] }` — for skill runs instead: `{ skill_id, skill_version,
  skill_body, host_agent: { id, name, version, provider, model, strategy, system_prompt },
  fingerprint }`
- `metrics`: `{ recall: number|null, precision: number|null, grounding_pass_rate: number|null,
  invalid_citations: int, cases_passed: int, cases_total: int, cases_errored: int,
  tp: int, fp_must_not_flag: int, fp_unlabelled: int, duplicates: int }`
- `cost_usd: number|null`, `cost_partial: boolean`, `trials: 1`

**EvalRunCaseResult** (server → client, in run detail)
- `case_id`, `case_name`, `status`: `passed | failed | errored`, `error?`
- `expectations`: frozen EvalExpectation[] each with `matched_finding_index | null`
- `findings`: grounded findings each with `classification`: `tp | duplicate | fp_must_not_flag |
  fp_unlabelled`
- `dropped`: `{ finding, reason }[]`
- `duration_ms`, `tokens_in`, `tokens_out`, `cost_usd|null`

**EvalRunComparison** (server → client)
- `base`: EvalRun, `head`: EvalRun, `same_dataset: boolean`
- `dataset_diff`: `{ added: int, removed: int, changed: int }`
- `metric_deltas`: per metric `head − base` (null when either side null)
- `config_diff`: `{ system_prompt_changed, model_changed, provider_changed, strategy_changed,
  skills_added[], skills_removed[], skills_version_changed[] }` (the prompt texts are in `base` /
  `head` for the client to render a line diff)
- `case_changes`: `{ case_id, case_name, base_status, head_status }[]` (only when `same_dataset`)

**EvalTrendPoint** (completed full runs only) — `run_id`, `started_at`, `recall|null`,
`precision|null`, `grounding_pass_rate|null`, `model`, `config_version`, `fingerprint`,
`dataset_version`, `case_count`, `cost_usd|null`, `cost_partial`, `trials`,
`dataset_changed_from_previous: boolean`.

**EvalRegression** (nullable, per-owner dashboard) — `base_run_id`, `head_run_id`,
`newly_failing_cases: int`, `regressed: { metric, delta_points }[]`,
`improved: { metric, delta_points }[]`.

**PromoteResult** (server → client) — `owner_kind`, `owner_id`, `new_version`,
`promoted_from_run_id`, `omitted_skills: { id, name }[]`,
`skills_not_rolled_back: { id, name, run_version, current_version }[]`.

**SkillEvalSettings** — `skill_id`, `host_agent_id|null`, `host_agent_is_default: boolean`.

**API surface** (direction client → server)
- preview a case from a finding; create / list / get / update / delete / confirm cases of an agent
- start a run for an agent (`POST /agents/:id/eval-runs`, 202); list an agent's runs; get a run
  with case results; compare two runs; list recent runs across the workspace; run all agents
- start a single-case run of a case; per-owner dashboard (latest metrics + deltas, trend points for
  a 7/30/90-day window, regression)
- promote the config of a completed full run (agent → new agent version; skill → skill restore)
- the same case / run / dashboard operations for a skill owner; get / set a skill's host agent

## Untrusted inputs

- The frozen case diff, PR title/body and file contents are third-party text. They reach the
  model only through the review engine, which already wraps untrusted sections and applies its
  injection guard; eval runs **shall not** add any unwrapped channel. They are rendered as plain
  text in the UI.
- Finding title / rationale / suggestion (model output) copied into expectation labels are
  displayed only; they are never fed back into a prompt and never used by scoring.
- Model output in eval runs is parsed by the engine's structured-output schema and passes the
  grounding gate before scoring.
- Expectation JSON typed by the user is validated against the shared schema on both client and
  server; it is data, not executable.

## Assumptions (sensible defaults, decided in this spec)

- A1: Runs are asynchronous with polling (no SSE live log for eval runs in v1).
- A2: One trial per case per run.
- A3: Matching is file + overlap only; labels are descriptive.
- A4: Errored cases count as misses (AC-22) rather than being excluded, so a broken prompt or model
  cannot look better by erroring.
- A5: Duplicate findings on an already matched anchor are neither TP nor FP.
- A6: Deleting an agent deletes its cases and runs, including an active run, which stops without
  writing further results (same rule as AC-81 for skills, D11).
- A7: The ≥ 8-case homework dataset may be produced through the UI or seeded as fixture data; the
  plan decides, but the hermetic sensitivity test owns its own fixture dataset.
- A8: The live (real-model) sensitivity check for the video follows the same three-prompt protocol
  as AC-47: baseline → modified → deliberately bad prompt (e.g. "Only report style nits; ignore
  security and correctness"); expected direction: recall falls on the bad prompt.
- A9: Regression threshold ≥ 2 percentage points or any passed → failed/errored case (D6).
- A10: Single-case runs are stored as eval runs (audit, cost) but excluded from aggregates (AC-52).
- A11: Trend windows are 7 / 30 / 90 days, default 30.
- A12: The "Run on save" preference is stored per browser, not per user or case.
- A13: The default host agent is the first agent by name that links the skill.

## Resolved decisions (confirmed by the user on 2026-12-09)

- D1: a captured case freezes only the finding's file plus files cited in its evidence (AC-4).
- D2: findings that match no expectation count as false positives in precision (AC-30).
- D3: eval runs get only the frozen diff, PR title/body and frozen config — no memory, project
  docs, repo-intel or intent (AC-18).
- D4: UI follows the mocks — regression banner, trend chart and "Run case" are in scope
  (AC-50–AC-68).
- D5: no "expect zero findings" case type; use `must_not_flag` anchors over the changed ranges.
- D6: the regression banner threshold is 2 percentage points (AC-60, A9).
- D7: single-case runs run in parallel with full runs in both directions; one active full run per
  owner (AC-20) and one active single-case run per case (AC-55) still apply (AC-54).
- D8: "Run on save" (AC-56–AC-59), "Promote vN" as a new append-only version (AC-69–AC-74) and the
  skill-owned Evals tab with a single host agent (AC-75–AC-81) are in scope.

- D9: no workspace-wide cap on concurrent single-case runs; the only limits are one active full
  run per owner (AC-20) and one active single-case run per case (AC-55).

- D10: "Promote sN" reuses the existing skill restore and its existing note "Restored from v<N>"
  (N = the restored skill version); no new note text (AC-74).
- D11: deleting an owner (skill or agent) deletes its eval cases and runs, including any active
  run; the active run stops without writing further results and no `failed` run of it survives
  (AC-81, AC-21, A6).

## Open questions

None.

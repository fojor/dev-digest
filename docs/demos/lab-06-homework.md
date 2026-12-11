# Demo: eval pipeline (lab-06-homework)

Scenario for the `demo-video` skill (`/demo-video` on branch `lab-06-homework`, or
`/demo-video docs/demos/lab-06-homework.md`). Each `## Video N` section becomes one file in
`demo/lab-06-homework/` (git-ignored): `0N-<name>.mp4`. Lines starting `Caption:` appear on screen.
Steps marked **(changes data)** change the dev DB. The `**Status:**` line under each video is
written by the skill (`scripts/mark.mjs`); a video marked ✅ is skipped unless you ask to re-record it.

Source: [docs/features/eval-pipeline/spec.md](../features/eval-pipeline/spec.md) (screens in `design/01…07`).

Common setup: stack running (`./scripts/dev.sh`), 1440×900, dark theme. Dev DB already holds the
eval dataset of **General Reviewer** (10 confirmed cases, 3 completed full runs, seeded with
`pnpm db:seed:eval` plus earlier runs), so no model call is needed on camera. Target length:
1–2 min per video.

**Note (not filmable):** `cd server && pnpm verify:l06` — the hermetic suite (scoring, snapshot freezing,
contract parity, prompt sensitivity with a fake provider, AC-45…AC-48, AC-82) is terminal-only.
Show it in a terminal if the course needs it.

**Not filmed:** "Run all evals" / "Run case" / "Run on save" (they call the model and cost money),
Promote **confirm** (appends an agent version) and deleting a case.

---

## Video 1 — Turn a finding into an eval case

**Status:** ✅ recorded 2026-12-09 · [01-turn-finding-into-case.mp4](../../demo/lab-06-homework/01-turn-finding-into-case.mp4) · 54 s

**Preconditions:** repo `fojor/crm`, PR **#2 "Autopilot setup, Sentry, and landing updates"** has a
**Security Reviewer** review with 2 open findings; no eval case is linked to them yet.
**Changes data:** accepts one finding (the eval case itself is **not** saved — the modal is cancelled).

1. Open PR **#2** (`/repos/4e35c4b1-5585-4446-8b62-abd4f3953eaa/pulls/2`), show the review findings.
   Caption: A review produced findings — each one can become a regression test
2. Hover **Turn into eval case** on an undecided finding (disabled).
   Caption: Only decided findings qualify: accept or dismiss first
3. Click **Accept** on the first finding **(changes data)**.
   Caption: Accepting says "this was a real issue" — ground truth for the agent
4. Click **Turn into eval case**. The modal opens with the name, **Diff / Files / PR meta** tabs and the expected JSON.
   Caption: A frozen copy of the diff plus a must_find expectation anchored to the finding
5. Click the **Diff**, then **PR meta** tab; hold.
   Caption: The input is frozen — later pushes to the PR never change the case
6. In the expected output change `start_line` to a value above `end_line`; hold on the red error.
   Caption: Live validation blocks a broken anchor before Save
7. Undo the edit, show **Run on save** (off by default), click **Cancel**.
   Caption: Nothing is stored until you Save — cancelling leaves no case behind

## Video 2 — Eval Dashboard: runs, regression banner, compare

**Status:** ✅ recorded 2026-12-09 · [02-eval-dashboard-compare.mp4](../../demo/lab-06-homework/02-eval-dashboard-compare.mp4) · 56 s

**Preconditions:** agent **General Reviewer** has 3 completed full runs on the same dataset
(`ds-4261eb · 10 cases`, configs v1, v1, v2).
**Changes data:** nothing (the Promote dialog is cancelled).

1. Open `/eval` via the sidebar **Eval Dashboard** link.
   Caption: One page for every agent's regression results
2. Hold on the **General Reviewer** card (recall, precision, citation, pass count) and the recent-runs table.
   Caption: Metrics are mechanical — file + line overlap, no LLM judge
3. Click the **General Reviewer** card.
   Caption: One agent: its runs, newest first
4. Hold on the banner ("2 cases newly failing") and the trend chart.
   Caption: The banner flags a drop of 2+ points against the previous comparable run
5. Hover a chart point.
   Caption: Each point shows model, config version, dataset version and cost
6. Tick the 19:33 and 19:42 runs in the table and click **Compare**.
   Caption: Compare two runs: metric deltas and a config diff
7. Scroll the modal: metrics, case status changes, system prompt line diff.
   Caption: See which cases flipped and which prompt change caused it
8. Click **Promote v2**, hold on the diff dialog, click **Cancel**.
   Caption: Promote rolls the config back as a new version — nothing is overwritten

## Video 3 — Evals tab on an agent and on a skill

**Status:** ✅ recorded 2026-12-09 · [03-evals-tab-agent-skill.mp4](../../demo/lab-06-homework/03-evals-tab-agent-skill.mp4) · 46 s

**Preconditions:** General Reviewer has 10 confirmed cases (incl. `retry-without-backoff` with a
`must_not_flag`); a skill without cases (e.g. `boundary-cases`).
**Changes data:** nothing (modals are cancelled, no run is started).

1. Open `/agents/a1db50aa-5f54-431e-9fbc-867a2801cfed?tab=evals`.
   Caption: Each agent has an Evals tab: its frozen cases and latest metrics
2. Hold on the case list (Passed / Failed, "expected N findings, got M") and metric cards with deltas.
   Caption: Failed cases show exactly what was expected and what the agent returned
3. Click `missing-await-on-save`.
   Caption: Open a case: read-only input, editable expectations, last-run result
4. Hold on **Last run** and the `must_find` JSON; click **Cancel**.
   Caption: Anchors are file + line range — tight anchors score best
5. Click **Run all evals**, hold on the confirmation ("Runs 10 confirmed cases … may cost money"), click **Cancel**.
   Caption: Cost guard: you always see how many cases will hit the model
6. Open `/skills`, select `boundary-cases`, click the **Evals** tab.
   Caption: Skills have their own evals, run through one host agent
7. Hold on the **host agent** picker.
   Caption: Pick the agent whose model and prompt run this skill's cases

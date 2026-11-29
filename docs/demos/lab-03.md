# Demo: new features of the lab-03 PR (PR intent + Smart Diff)

Scenario for the `demo-video` skill (`/demo-video` on branch `lab-03`, or
`/demo-video docs/demos/lab-03.md`). Each `## Video N` section becomes one file in
`demo/lab-03/` (git-ignored): `0N-<name>.mp4`. Lines starting `Caption:` appear on screen.
Steps marked **(changes data)** change the dev DB. The `**Status:**` line under each video is
written by the skill (`scripts/mark.mjs`); a video marked ✅ is skipped unless you ask to re-record it.

Common setup: stack running (`./scripts/dev.sh`), 1440×900, dark theme, repo `fojor/crm`
selected. All three videos use PR **#2 "Autopilot setup, Sentry, and landing updates
(Checkbox, pricing)"** (138 files in all 5 role groups, a real description with linked
specs). Target length: 1–2 min per video.

Features: `docs/features/intent-layer/spec.md` (videos 1–2), `docs/features/smart-diff/spec.md`
(video 3).

---

## Video 1 — PR intent: what the PR is meant to change, and where that came from

**Status:** ⏳ not recorded

**Preconditions:** `fojor/crm` PR #2 has no intent yet (the card shows "Intent has not been
classified yet."); the `review_intent` feature model has a provider key in Settings.
**Changes data:** stores the derived intent for PR #2 (one cheap model call).

1. Open `/repos/<fojor/crm>/pulls/2` (the **Overview** tab).
   Caption: A large PR: 138 files, 81 commits — what is it actually meant to change?
2. Pause on the **PR INTENT** card above the description: "Intent has not been classified yet."
   Caption: Before reviewing, DevDigest first works out why the PR was opened
3. Click **Classify intent** **(changes data)**. The card shows "Classifying…".
   Caption: One cheap model call reads the title, description, linked issues and specs
4. *(off camera)* Wait until the card shows the summary (up to 1 min).
5. Hold on the quoted summary and the confidence chip.
   Caption: The derived intent, in one sentence, with how sure the model is
6. Pause on the **IN SCOPE** and **OUT OF SCOPE** columns.
   Caption: In scope vs out of scope — the reviewer uses this to cut noise
7. Click **Sources (n)** to expand the list. Hover a source with "changed in this PR"
   (a `docs/features/autopilot-setup/…` spec).
   Caption: Every claim is traceable — specs the PR changes are read as sources too
8. Pause on the footer ("Classified by … · …") and the **Re-classify** button.
   Caption: Stored per PR head — if the PR changes, the card says so and offers Re-classify

## Video 2 — Scope-aware review: findings tagged against the PR's intent

**Status:** ⏳ not recorded

**Preconditions:** video 1 done (PR #2 has an intent with medium or high confidence); at least
one enabled reviewer agent; a provider key in Settings.
**Changes data:** adds a review run on PR #2 (one run per enabled agent).
**Not filmed:** the prompt itself (the `## PR intent (derived)` section) — it is in the run's
trace, too dense for the video. An "Out of scope" chip only appears if the model flags an
out-of-scope finding; if none appears, keep the take without step 6.

1. Open `/repos/<fojor/crm>/pulls/2`.
   Caption: Now review the PR — with its intent as context
2. Click **Run Review** → run all enabled agents **(changes data)**.
   Caption: The intent goes into the reviewer prompt as untrusted context
3. *(off camera)* Wait until the run finishes (up to 3 min).
4. Click the **Agent runs** tab and open the new run.
   Caption: Findings are judged against what the PR set out to do
5. Hold on a finding card.
   Caption: Security findings are never dropped, whatever the scope says
6. Pause on a finding with the **Out of scope** chip.
   Caption: Out-of-scope problems stay visible but are marked, not mixed with the real work

## Video 3 — Smart Diff: files grouped by role, findings inside the diff

**Status:** ⏳ not recorded

**Preconditions:** PR #2 has a review with the SUGGESTION "Hardcoded Sentry DSN in
client-side code" on `apps/dashboard/src/main.tsx:7` (active, not dismissed). If video 2 ran
first, its new findings show here too — that is fine.
**Changes data:** dismisses that one finding in the last step.

1. Open `/repos/<fojor/crm>/pulls/2` and click **Files changed**.
   Caption: 138 changed files — Smart Diff sorts them by what they are, not by name
2. Pause on the group headers: **Core**, **Tests**, **Wiring**, **Docs**, **Boilerplate**, each with its colour
   and "N files"; the Core header shows the findings counter.
   Caption: Core first, then tests, wiring, docs, boilerplate — no model call, just path rules
3. Click the **Docs** header to collapse the group, then click it again.
   Caption: Any group folds away; docs and boilerplate files start collapsed anyway
4. Scroll down through Core into Tests.
   Caption: The group header stays pinned under the PR header while you scroll
5. Scroll to `apps/dashboard/src/main.tsx`. Pause on the dot next to the path and the
   **suggestion** label with the coloured bar on line 7.
   Caption: Review findings appear right on the line they are about
6. Click **Show comments (n)**. The finding card opens under line 7.
   Caption: The full finding, under its line — title, rationale and suggested fix
7. Click the card header to collapse it to one line, then expand it again.
8. Click **Original order**; the groups disappear and files follow GitHub order. Click
   **Smart Diff · grouped by role** to switch back.
   Caption: One click back to GitHub order — findings still work there
9. Click **Dismiss** on the finding **(changes data)**. The card goes muted; the line bar,
   the file dot and the Core counter disappear.
   Caption: Dismiss — the counters update at once, no reload

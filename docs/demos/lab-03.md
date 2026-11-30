# Demo: new features of the lab-03 PR (PR intent + Smart Diff)

Scenario for the `demo-video` skill (`/demo-video` on branch `lab-03`, or
`/demo-video docs/demos/lab-03.md`). Each `## Video N` section becomes one file in
`demo/lab-03/` (git-ignored): `0N-<name>.mp4`. Lines starting `Caption:` appear on screen.
Steps marked **(changes data)** change the dev DB. The `**Status:**` line under each video is
written by the skill (`scripts/mark.mjs`); a video marked ✅ is skipped unless you ask to re-record it.

Common setup: stack running (`./scripts/dev.sh`), 1440×900, dark theme. Video 1 uses
`fojor/crm` PR **#2 "Autopilot setup, Sentry, and landing updates (Checkbox, pricing)"** (138
files, a real description with linked specs). Videos 2–3 use `fojor/dev-digest` PR **#4
"refactor(agents): rename version history endpoints to revisions"** (4 files, CRITICAL and
WARNING findings on lines inside the diff). Target length: 1–2 min per video.

Features: `docs/features/intent-layer/spec.md` (videos 1–2), `docs/features/smart-diff/spec.md`
(video 3).

---

## Video 1 — PR intent: what the PR is meant to change, and where that came from

**Status:** ✅ recorded 2026-11-30 · [01-pr-intent.mp4](../../demo/lab-03/01-pr-intent.mp4) · 35 s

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

**Status:** ✅ recorded 2026-11-30 · [02-scope-aware-review.mp4](../../demo/lab-03/02-scope-aware-review.mp4) · 41 s

**Preconditions:** `fojor/dev-digest` PR #4 already has a derived intent (medium confidence);
the **API Contract Reviewer** agent is enabled; a provider key in Settings. Recorded in two
parts joined with ffmpeg (`02a-…` starts the run, `02b-…` shows the result), because the
runner can only wait for text to appear, not for a run to end.
**Changes data:** adds one API Contract Reviewer run on PR #4 — record video 3 first, since the
new run becomes the "latest review" Smart Diff shows.
**Not filmed:** the prompt's `## PR intent (derived)` section (inside the user/diff block of the
trace, too dense for video). An "Out of scope" chip appears only when the model tags a finding
out of scope; in the 2026-11-30 take all 5 findings were in scope, so the video says so instead.

1. Open `/repos/<fojor/dev-digest>/pulls/4` (**Overview**). Hold on the PR INTENT card.
   Caption: This PR already has a derived intent: what is in scope and what is not
2. Click **Run Review** and pick **API Contract Reviewer** **(changes data)**. The Agent runs tab
   opens with the live log ("Intent: reused … scope filter on").
   Caption: Now review it — the intent goes into the reviewer prompt as context
3. *(off camera)* Wait until the run finishes (seconds on this 4-file PR).
4. Open the **Agent runs** tab (`?tab=findings`); hold on the new run: "5 findings · 4 blockers".
   Caption: …seconds later: the run is done — 5 findings, 4 of them blockers
5. Pause on the findings list ("Renamed public endpoints without backward compatibility" first).
   Caption: Every finding was checked against the PR's intent — all five are in scope
6. Hold on the list.
   Caption: Security findings are never dropped; an out-of-scope one gets an "Out of scope" chip

## Video 3 — Smart Diff: files grouped by role, findings inside the diff

**Status:** ✅ recorded 2026-11-30 · [03-smart-diff.mp4](../../demo/lab-03/03-smart-diff.mp4) · 61 s

**Preconditions:** `fojor/dev-digest` PR #4 (`/repos/12bf0f1b-d442-489c-9eb9-cde6959aa8ef/pulls/4`)
has a review whose latest run per agent has 3 CRITICAL and 1 WARNING findings, all active and
anchored on diff lines: CRITICAL on `server/src/modules/agents/routes.ts:129` ("Removed
endpoints…") and `server/src/vendor/shared/contracts/knowledge.ts:220`, `:222`; WARNING on
`routes.ts:133` ("New required query parameter `limit`…").
**Changes data:** nothing (the severity filters and toggles are view state only).

1. Open `/repos/<fojor/dev-digest>/pulls/4?tab=diff` (**Files changed**).
   Caption: Smart Diff sorts the changed files by what they are, not by name
2. Pause on the group headers: **Core** (blue, "3 files") with a red **3** and an amber **1**
   pill, then **Tests** (green, "1 file").
   Caption: Core first, then tests — each group counts its findings per severity
3. Scroll past `helpers.ts` to `server/src/modules/agents/routes.ts` (second in Core). Pause on
   the dot next to the path, the red
   **blocker** bar and label on line 129 with its finding card open under it, then the amber
   **warning** on line 133.
   Caption: Findings sit on the exact line they are about, with the full card under it
4. Keep scrolling through `routes.ts` into `knowledge.ts`.
   Caption: The group header stays pinned under the PR header while you scroll
5. Click the amber **1** pill in the Core header. Core now shows only `routes.ts` and reads
   "1 of 3 files".
   Caption: The counters are filters — show only the files with a warning
6. Click the amber pill again (all 3 files back), then the red **3** pill: `routes.ts` and
   `knowledge.ts` stay, "2 of 3 files". Click it again to clear.
   Caption: One severity at a time — click again to see every file
7. Click a finding card header to collapse it to one line. Click **Hide comments (n)**: the
   cards go, the bars and labels stay. Click **Show comments (n)**.
   Caption: Cards are shown by default — hide them to read the code with just the markers
8. Click the **Tests** header to fold the group, then click it again.
   Caption: Any group folds away; docs and boilerplate files start collapsed anyway
9. Click **Original order** in the switch; the groups disappear and files follow GitHub order.
   Click **Smart order** to switch back.
   Caption: One click back to GitHub order — findings still work there

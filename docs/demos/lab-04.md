# Demo: Blast Radius on the PR page and in Claude Code (lab-04, M4 homework)

Scenario for the `demo-video` skill (`/demo-video` on branch `lab-04`, or
`/demo-video docs/demos/lab-04.md`). Each `## Video N` section becomes one file in
`demo/lab-04/` (git-ignored): `0N-<name>.mp4`. Lines starting `Caption:` appear on screen.
Steps marked **(changes data)** change the dev DB. The `**Status:**` line under each video is
written by the skill (`scripts/mark.mjs`); a video marked ✅ is skipped unless you ask to re-record it.

Common setup: stack running (`./scripts/dev.sh`), 1440×900, dark theme, repo `fojor/dev-digest`
selected (repo id `12bf0f1b-d442-489c-9eb9-cde6959aa8ef`), its index `full` (resync done on
2026-12-01, indexed commit `12a13de`).

The homework asks for **one 1–3 min video**. It is cut from two takes: Video 1 (browser, filmed
by the skill) and Video 2 (Claude Code, filmed by hand), joined in that order
(`ffmpeg -f concat … demo/lab-04/all.mp4`). Target: ~1:45 + ~0:35.

Homework "how to check" → steps: summary (V1.2) · callers + endpoints under a symbol (V1.3) ·
open a caller and show it uses the changed function (V1.4) · click file:line → GitHub (V1.4) ·
no-callers and incomplete-index states (V1.8–V1.11) · the same map in Claude Code (V2.1–V2.3) ·
one sentence on why no model and no re-parse (V2.4).

---

## Video 1 — Blast radius: what else a PR can break

**Status:** ✅ recorded 2026-12-01 · [01-blast-radius.mp4](../../demo/lab-04/01-blast-radius.mp4) · 72 s

**Preconditions:** throwaway PR **#6 "test(blast): Blast Radius demo cases"** in
`fojor/dev-digest` (branch `test/blast-radius-demo`, open, do not merge) synced into DevDigest
(`/repos/12bf0f1b-d442-489c-9eb9-cde6959aa8ef/pulls/6`); its map reads 11 symbols · 5 callers ·
2 endpoints · 0 crons with groups `createDb()`, `loadConfig()`, `RunHistory()`; Prior PRs lists
#3, #1, #257. PR **#4** (`/pulls/4`) has 1 changed symbol and 0 callers. For steps 10–11 the API
is restarted with `REPO_INTEL_ENABLED=false` (off camera) and restored afterwards — the user's
call; without it, stop after step 9.
**Changes data:** nothing (steps 10–12 restart the API with a different env flag, no DB writes).
**Not filmed:** **Resync** on a partial index — every indexed repo in the dev DB is `full`, so the
button never shows; covered by `BlastRadiusCard.test.tsx`.

1. Open `/repos/12bf0f1b-d442-489c-9eb9-cde6959aa8ef/pulls/6`, tab **Overview**.
   Caption: A small PR that changes a shared helper — createDb in server/src/db/client.ts
2. Hold on the **Blast radius** card next to **PR Intent** (same height): the stats row
   11 symbols · 5 callers · 2 endpoints · 0 crons.
   Caption: Blast radius answers "what else can this diff break?" — at a glance
3. Hold on the open group **createDb()** (2 callers): `server/src/app.ts:44` (`buildApp`),
   `server/src/db/seed.ts:310` (`seed`) and the chips `GET /health`, `GET /health/ready`.
   Caption: Each changed symbol: who calls it (file:line) and the endpoints that depend on it
4. Click the caller link `server/src/app.ts:44`. GitHub opens `app.ts` at line 44 —
   `createDb(config.databaseUrl)` — on the indexed commit `12a13de`.
   Caption: One click opens that exact line on GitHub — a real caller of createDb
5. Go back to the PR page. Click the **loadConfig()** row: callers `app.ts:43` and `server.ts:6`.
   Caption: Groups expand like a tree, sorted by rank; test files are not counted as callers
6. Click **Graph** in the Tree / Graph toggle. Hold on the graph and its legend
   (changed symbol · callers · endpoints affected).
   Caption: The same map as a graph: changed symbol → callers → affected endpoints
7. Click **Tree**. Click **Prior PRs touching these files** (badge 3): #3, #1, #257 with author,
   merge date and the first line of each description.
   Caption: Earlier PRs that touched these files — read from GitHub, no model involved
8. Open `/repos/12bf0f1b-d442-489c-9eb9-cde6959aa8ef/pulls/4`, tab **Overview**.
   Caption: Another PR: its changed symbol is not called anywhere in the repo
9. Hold on "1 changed symbol(s), no downstream callers found."
   Caption: No callers → a clear message, never an empty card
10. *(off camera)* Restart the API with `REPO_INTEL_ENABLED=false`; reload PR #6.
11. Hold on the badge **Index incomplete · repo intelligence is off** and the text
    "The repo index isn't ready, so the blast radius can't be shown".
    Caption: No index → the card says why, instead of pretending there is no impact
12. *(off camera)* Restart the API with repo intelligence back on.

## Video 2 — The same map in Claude Code (record by hand)

**Status:** ✅ recorded 2026-12-01 · [02-claude-code.mp4](../../demo/lab-04/02-claude-code.mp4) · 40 s

**Preconditions:** Claude Code restarted after the lab-04 changes, so the `devdigest` MCP server
runs the new `get_blast_radius` (args `repo`, `pr_number`; read-only); the PR #6 page open in a
second window.
**Changes data:** nothing.
**Note:** terminal-only — the `demo-video` runner can't film it. Record the screen by hand
(QuickTime), save as `demo/lab-04/02-claude-code.mp4`, then concat after Video 1.

1. In Claude Code ask: "Show the impact map (blast radius) of PR #6 in fojor/dev-digest".
   Caption: Coding agents get the same map through the devdigest MCP server
2. Claude calls `get_blast_radius` (repo `fojor/dev-digest`, pr_number 6). Hold on the answer:
   "11 changed symbols → 5 callers, 2 endpoints, 0 crons", groups `createDb`, `loadConfig`,
   `RunHistory`.
   Caption: Same route, same answer as the card on the PR page
3. Put the PR page next to it and point at `createDb()` → `app.ts:44`, `seed.ts:310`,
   `GET /health`.
   Caption: Identical callers and endpoints in the browser and in Claude Code
4. Hold on the final screen.
   Caption: No model, no re-parse: repo-intel indexed the repo at clone time; this just reads it

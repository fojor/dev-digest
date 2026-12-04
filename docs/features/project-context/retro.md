# Project Context — workflow retro

Run: 2026-12-04 · Sessions: f6623182 (spec), 2ea88d12 (plan), a7e3b3dd (/run-plan, demo, UI rework) · Branch: lab-04 → moved to lab-05 after the run · Mode: multi-agent (W1 → W2 ∥ W3) · Window: 14:27 → 17:18 local (2h50m); /run-plan itself 16:03 → 16:37 (33m45s)

## Summary
The run delivered all 15 steps in one implement round. It needed 2 join fixes, 1 verifier fix round and 0 architecture findings. It ended **INCOMPLETE**, with AC 38/39 MET and only user-run checks left (NFR1 timing, a live LLM run, the C21 PR note). The whole feature cost **76.8M input tokens processed** (98% cache reads) over 523 API calls. The /run-plan window alone was 35.2M.

The biggest problem was the UI: it did not match the design mockups, and the user found this after the run. The spec cites the designs only by name (spec §Inputs, "design example"), so the planner and the W3 implementer never saw them. A fourth implementer (#11) and ~27M tokens of orchestrator context went into the demo, the branch move and that rework. The orchestrator's context peaked at 334K.

Two of the three defects found at join and verification (J1 and J2) were already recorded in INSIGHTS, but they were not applied. Every verifier run was structurally guaranteed to be INCOMPLETE, because its hook forbids checks the plan and its brief ask for.

Top recommendation: design examples go into the repo as files, and the spec cites them by path. The plan names them in every UI step, and the client stream reads them.

## Metrics

Whole feature (3 sessions):

| Agents | Turns (API calls) | Input processed | of it cache reads | Output | Tool errors |
| --- | --- | --- | --- | --- | --- |
| 11 | 523 | 76.76M | 75.07M (98%) | 457.5K | 22 |

| Who | Runs | Turns | Input processed | Share | Output | Wall time |
| --- | --- | --- | --- | --- | --- | --- |
| main f6623182 (spec, no subagent) | 1 | 35 | 4.65M | 6% | 35.5K | 1h07m |
| main 2ea88d12 (planning) | 1 | 32 | 3.44M | 4% | 14.3K | 16m25s |
| main a7e3b3dd (/run-plan + demo + rework) | 1 | 163 | 36.28M | 47% | 83.6K | 1h15m |
| ↳ main while agents ran (a7e3b3dd) |  | 129 | 26.65M | 35% | 70.4K | 1h06m |
| implementer | 7 | 151 | 17.07M | 22% | 181.1K | 22m21s |
| plan-verifier | 2 | 87 | 9.97M | 13% | 62.6K | 12m32s |
| implementation-planner | 1 | 41 | 4.61M | 6% | 71.6K | 10m46s |
| architecture-reviewer | 1 | 14 | 0.73M | 1% | 8.8K | 1m18s |

/run-plan window only (a7e3b3dd, 16:03 → 16:37:50): 9 agents · 291 turns · **35.21M** processed (34.10M cache reads) · 248.9K output · 15 errors. By role: implementer 14.91M (42%), plan-verifier 9.97M (28%), orchestrator 9.60M (27%), architecture-reviewer 0.73M (2%).

Outside that window, the orchestrator in a7e3b3dd spent 36.28M − 9.60M = **~26.7M** on the demo, the branch move and directing #11. That is more than all implementers together. Its context went from 95.6K to a peak of **334K** (opus-5-5).

Token volume per model: opus-5-5: all 3 main sessions, #1 planner, #8 and #10 verifiers (≈ 54.9M). sonnet-5-5: implementers and the architecture reviewer (≈ 17.8M).

- **Input processed** = input + cache writes + cache reads over every API call: the cost driver (turns × context). Cache reads are cheap per token but dominate the volume.
- **Ctx first→peak** = context at the first and at the largest call. A peak above ~150K or 10× growth means the agent should have been split or briefed tighter.
- **hook-denied** = a turn spent on a command the agent's own hook forbids.

## Order and timeline

```mermaid
gantt
  dateFormat HH:mm
  axisFormat %H:%M
  section main
  spec chat (f6623182)            : 14:27, 15:35
  planning (2ea88d12)             : 15:36, 15:52
  /run-plan (a7e3b3dd)            : 16:03, 16:37
  demo + branch move + rework     : 16:37, 17:18
  section implementation-planner
  #1 Plan (TURN LIMIT)            : 15:36, 15:47
  section implementer
  #2 W1 contracts+core            : 16:05, 16:07
  #3 W2 server                    : 16:07, 16:15
  #4 W3 client                    : 16:07, 16:15
  #5 J1 fix                       : 16:17, 16:17
  #6 J2 fix                       : 16:17, 16:18
  #9 AC16/AC22 fix                : 16:30, 16:31
  #11 UI to mockups               : 17:08, 17:12
  section reviewers
  #7 architecture-reviewer        : 16:21, 16:23
  #8 plan-verifier                : 16:23, 16:30
  #10 plan-verifier re-run        : 16:31, 16:36
```

Launch order matched plan §6: W1, then W2 ∥ W3 (started 0.006 s apart), join, then review.

- **Serial, not parallel:** the plan said plan-verifier and architecture-reviewer run "in parallel (read-only)". #7 ran first (16:21–16:23), then #8 started. That cost ~1.5 min of wall time, a small amount.
- **Join gap:** 16:15 → 16:21. The orchestrator ran the full check table and the browser check, and launched the fixes J1 and J2. That gap is expected.
- **Waiting on the human:** the main idle time came before the run, while the user decided on the planner's turn limit (15:47 → 16:03). It came again after the run, during the demo and the branch move.

## Agents

### #1 implementation-planner — plan Project Context (opus, 41 turns, 24K→159K, 4.61M)
- **Hard:**
  - Hit **TURN LIMIT** at 41 turns. The user asked about the limit, raised it to 100 and had the orchestrator check whether a re-run was needed (5 of the 6 interventions in 2ea88d12).
  - Errors: 1 hook-denied (`sed` with two ranges), 2 command-failed: zsh `--include=*.tsx` glob (no matches found) and `git grep` exit 128.
  - Peak context 159K.
- **Easy:** the plan itself held up. The verifier found every AC covered, with one plan gap (AgentDetailView VALID_TABS).
- **Duplicated:** it read `client/INSIGHTS.md` twice and `server/CLAUDE.md`, `client/CLAUDE.md`, `trace.ts` that the implementers then re-read.
- **Missed:**
  - The **design examples**: the plan has no reference to the mockups.
  - The known INSIGHTS on contract-file runtime imports (client 2026-11-25) and reviewer-core test typecheck scope (reviewer-core 2026-11-25). The plan's C18 says to use a throwaway tsconfig, which only the orchestrator could run.
  - The VALID_TABS gap.
- **Report:** the report is the whole plan, **84.8K chars**. The brief asked for "the complete plan.md Markdown in your final report", so the orchestrator pays for it on every later turn.

### #2 implementer — W1 contracts + reviewer-core (sonnet, 11 turns, 22K→80K, 0.73M)
- **Easy:** done in 11 turns; brief 103 chars (plan path + stream).
- **Hard:**
  - 1 command-failed: BSD `sed -i` without a suffix ("bad flag in substitute command").
  - Read `test/run.test.ts` 6 times.
- **Missed:**
  - **J2:** `trace.ts` imported `./project-context.js` at runtime, which 500s the Next client. The client INSIGHTS entry for this was not injected, because W1 edits `server/src/vendor/shared` and only copies to the client.
  - **J1:** the implicit-any errors in its own test. It ran the throwaway tsconfig, saw the errors and wrote them off as "likely config artefact". Report: "I did not investigate further".

### #3 implementer — W2 server (sonnet, 51 turns, 23K→194K, 6.96M)
- **Hard:**
  - Peak **194K** (above 150K); 6 skills loaded up front.
  - 3 command-failed in a row on one edit to `schema/context.ts`: BSD `sed -i`, then python, then `sed` again. The cause was a `**/` glob inside a block comment that broke drizzle-kit. This is a good insight candidate, recorded in its report.
- **Easy:** DONE in one pass. The arch review found 0 findings, and every server AC was MET.
- **Missed:** none in the code. It did not run `db:migrate` or the NFR1 timing, both deferred to the join and the user by design.

### #4 implementer — W3 client (sonnet, 46 turns, 23K→215K, 6.75M)
- **Hard:** peak **215K**, the largest of the run; 5 skills loaded up front.
- **Easy:** 0 errors, and all client checks green on the first try.
- **Missed:**
  - AC16 hint text ≠ spec, and AC22 reordering stayed on when a filter matched every row. Both were found by verifier #8 and fixed by #9.
  - **The mockups:** never seen, because nothing in the spec, plan or brief pointed to them. This led to the after-run rework #11.
  - Found the VALID_TABS gap itself.

### #5, #6, #9 implementer — fix rounds (4–6 turns each, ≤35K, ≤0.19M each)
- **Easy:** fresh agents with tight briefs (0.7–1.2K chars naming file, line and expected result) closed J1, J2 and AC16/AC22 in under 40 s each. This is the root INSIGHTS 2026-12-04 pattern working as intended.

### #7 architecture-reviewer — round 1 (sonnet, 14 turns, 21K→82K, 0.73M)
- **Easy:** PASS, 0 findings.
- **Hard:** 1 hook-denied (`xargs`).
- **Missed (scope):** its base ref covered 309 files, because the plan base is far from HEAD. It narrowed itself to `git diff HEAD` plus untracked files. The brief should give that scope.

### #8 plan-verifier — final gate (opus, 44 turns, 12K→181K, 5.46M)
- **Hard:**
  - **5 hook-denied:** output redirection ×2, `cmp`, `curl`, throwaway `tsc`. Its brief invited curl: "the dev servers… are running if you want to probe the API with curl". The hook denies curl.
  - Peak 181K; report 20.7K chars.
  - Ran the full `.it.test` suite twice (a flaky pre-existing test).
- **Easy:** found the two real PARTIALs (AC16, AC22) with exact next actions.
- **Missed (structural):** C18, `db:migrate`, the browser check and API probes came back "NOT VERIFIED — run these". The orchestrator had already run them at the join and logged them in run.md. The verifier may not accept that as evidence, and its hook forbids running them, so INCOMPLETE was guaranteed.

### #10 plan-verifier — re-run (opus, 43 turns, 12K→160K, 4.52M)
- **Hard:**
  - **5 hook-denied** again: redirection ×2, `for` loop, `cmp`, `git -C`. They are the same kinds as #8, so nothing carried over between runs.
  - Report **27.9K chars**. It re-verified all 60 S sub-checks, while only 2 items had changed.
- **Duplicated:** it re-read most of what #8 read (routes.ts, errors.ts, policies.ts, service, working-tree, commit-docs, ContextTab) and re-ran every package suite. Re-running checks is intended. Re-reading the whole matrix for a 2-item fix round is not.

### #11 implementer — align UI to mockups (sonnet, 27 turns, 26K→108K, 2.16M)
- **Easy:** 0 errors in 27 turns. The orchestrator wrote a 6.0K brief listing concrete differences F1–F6 with mockup paths.
- **Missed:**
  - No visual check: "no browser tool"; the report asks the user to eyeball it.
  - F5 block order and F1 auto-select were left as deviations. Both are reasonable: the mockup disagreed with the real prompt order.
  - The F6 form-reset bug was found only while filming the demo.

## Duplication
- `plan.md` was read by every implementer and verifier, and 4× by the orchestrator. Expected: it is the contract. But the verifiers re-read it 2–3× each, because it is 84K.
- `test/run.test.ts`: #2 read it 6×, #5 4×. The J1 fixer re-read the file to find two lines the brief already named.
- Verifier #8 → #10: the same ~10 server and client files and the same full suites. The second run needed only AC16, AC22 and a regression pass.
- Orchestrator vs verifiers: `check-contracts`, the three package suites and the `.it` suite were run at the join and again by each verifier. Re-running by the verifier is intended. Running the `.it` suite twice in #8 to confirm a flaky test is waste: test-writer owns that.
- Skills: W2 loaded 6 skills and W3 loaded 5 at start (zod, typescript-expert and others). Root INSIGHTS 2026-12-04 says to load only the mandatory skills the step names.

## What the agents missed
| Item | Found by | Gap in |
|------|----------|--------|
| UI does not match the mockups (F1–F5) | **user, after the run** | spec (designs named, not attached), plan (no design refs in S11–S15), /run-plan (no visual check against designs) |
| New-doc dialog keeps old values (F6) | orchestrator while filming the demo | spec edge case / test |
| J2 client 500 from `trace.ts` runtime import | orchestrator browser check at join | plan constraints (known client INSIGHT not cited); no gate enforces "contract files import only zod" |
| J1 implicit-any in reviewer-core tests | orchestrator throwaway tsc at join | reviewer-core typecheck excludes `test/` (known reviewer-core INSIGHT); W1 dismissed the signal |
| AC16 hint text, AC22 filter edge | plan-verifier #8 | implementer self-check against exact spec strings; plan said the SkillsTab pattern "already meets AC22" |
| AgentDetailView VALID_TABS | implementer #4 | plan impact map |
| Work done on lab-04 instead of a new lab-05 | user, after the run | user decision (the plan brief said "stays on lab-04"); the /run-plan preflight could show the branch and its last commits |

## Human interventions
13 messages during the window, after the first agent started.

- **Decisions (expected), 6:**
  - raise maxTurns to 100;
  - re-check the plan;
  - start /run-plan (issued twice: first with the spec path, then with the slug);
  - record a demo;
  - captions in Ukrainian;
  - commit.
- **Translations / questions, 4:**
  - "переклади на українську" ×2;
  - "який ліміт ходів?";
  - "чи потрібно ще раз запустити планувальник…".
- **Corrections (gaps), 3:**
  - interrupted a destructive `rm` in the demo clone;
  - "поточні зміни і попередні 5 комітів … в окрему гілку lab-05";
  - "реалізований UI не зовсім відповідає макетам". The UI correction is the costly one: agent #11 plus ~10 orchestrator turns of comparison at a 300K+ context.

## Recommendations
| # | Priority | Target | Change | Evidence | Expected effect |
|---|----------|--------|--------|----------|-----------------|
| 1 | high | `.claude/skills/spec-writing` + `.claude/agents/spec-creator.md` | Design examples the user provides are saved under `docs/features/<slug>/design/*.png`, and the spec's Inputs table cites the **path**, not only a name. | spec §Inputs lines 197–200 name the designs only; the PNGs appeared later in `demo/lab-05/mockups/`; user correction "UI не відповідає макетам"; #11 cost 2.16M plus ~10 orchestrator turns at 300K+ | Removes the after-run UI rework; W3 builds against the designs the first time |
| 2 | high | `.claude/agents/implementation-planner.md` (plan template) + `/run-plan` | Every UI step lists the design files it implements. The /run-plan join adds a "screenshot vs design" check for each changed page, run by the orchestrator before review. | #4 and #11 never saw the designs; #11 report: "I did not compare against the dev server visually" | Catches layout drift inside the run instead of from the user |
| 3 | high | `.claude/agents/hooks/` (plan-verifier allowlist) + `.claude/agents/plan-verifier.md` | Allow `cmp`/`diff`, `git -C`, `curl` to 127.0.0.1 only, and add "no redirects or loops; run each command plainly" to the prompt. Let the verifier accept orchestrator join evidence from run.md for checks its hook forbids (`db:migrate`, browser), marked "join evidence", instead of NOT VERIFIED. | 10 hook-denied in #8 and #10 (redirection ×4, cmp ×2, curl, for, tsc, git -C); #8's brief invited curl; both verdicts INCOMPLETE on items already run at the join | −10 wasted turns per 2 runs; a PASS becomes reachable |
| 4 | high | `scripts/check-contracts.sh` (or ESLint) + `reviewer-core/package.json` | Enforce known lessons with gates: (a) fail when a `vendor/shared/contracts/*.ts` file imports anything but `zod`; (b) add `tsconfig.test.json` and make `npm run typecheck` cover `test/`. | J2 and J1 both repeat INSIGHTS entries (client 2026-11-25, reviewer-core 2026-11-25); 2 join fix agents plus orchestrator browser debugging | Both defects fail CI in W1 instead of at the join; plan C18 "throwaway tsconfig" disappears |
| 5 | medium | `.claude/agents/implementation-planner.md` + /run-plan's planner brief | The planner returns a short report (verdict, questions, Spec changes needed) and writes plan.md through the orchestrator once. Never return the whole plan as the report. Add a reading budget: read the paths the brief names, stop at about 60% of maxTurns, and draft. | #1 report 84.8K chars; TURN LIMIT at 41 turns with peak 159K; 5 user messages about it | Smaller orchestrator context on every later turn; no turn-limit stop |
| 6 | medium | `.claude/agents/plan-verifier.md` + `/run-plan` re-verify brief | Re-verify mode: re-check only the items the fix round touched plus a full check re-run, and output a delta report (≤ 5K chars), not a new 60-row matrix. | #10 cost 4.52M and 27.9K chars to confirm 2 items | ~−3.5M tokens per re-verify round |
| 7 | medium | `.claude/agents/implementer.md` | Load only the skills the plan step names, max 2–3 per stream. Treat any error a self-check shows in its own new file as a defect to fix, not "likely config artefact". | W2 6 skills (peak 194K), W3 5 skills (peak 215K); W1 dismissed the implicit-any it saw (became J1) | Lower peak context in W2/W3; J1 fixed in-stream |
| 8 | low | `/run-plan` (orchestrator guidance) | Hand post-run work (demo recording, branch moves, rework triage) to a fresh session or subagent instead of the 300K run context. Give architecture-reviewer the diff scope (`git diff HEAD` + untracked) when the plan base is far from HEAD. | main a7e3b3dd ~26.7M after the run, ctx 95.6K→334K; #7 base covered 309 files | Cuts the largest single cost block in this feature |

Retro tooling notes (not product):
- SKILL.md documents `--session <id>` but `collect.mjs` takes sessions as positional args.
- `--slug` pulled in a "btw" fork session (34811748) whose subagents duplicate a7e3b3dd's. The digest showed every agent twice as "?" with "attempt N" flags, which doubled the totals (147M vs 76.8M).
- The digest's Window line is in UTC while agent start times are local.

## Insight candidates
- root · SDD designs · design examples pasted into the spec chat exist only in that session: spec-creator cites them by name ("design example"), and the planner and implementers never see them → save the images in the repo and cite paths in the spec and in the plan's UI steps, because otherwise the UI is built from text alone and only the user catches the drift after the run · docs/features/project-context/spec.md §Inputs, implementer #11 rework.
- root · repeated known defects · two of three join and verify defects (contract-file runtime import → Next 500; reviewer-core tests not typechecked) were already INSIGHTS entries but were not injected into the stream that hit them (W1 edits `server/src/vendor/shared` and only copies to client/) → turn such entries into gates (check-contracts, typecheck scope) rather than relying on hooks injecting per-module INSIGHTS · run.md J1/J2, client INSIGHTS 2026-11-25, reviewer-core INSIGHTS 2026-11-25.

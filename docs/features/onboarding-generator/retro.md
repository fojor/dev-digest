# Onboarding Generator — workflow retro

Run: 2026-12-04 · Sessions: 8b258d06 (spec), 124efb3c (plan + /run-plan) · Branch: lab-05 · Mode: multi-agent (W1 → W2 ∥ W3) · Window: 22:08 → 23:48 local (1h40m wall, ~20 min of it idle between commit and /run-plan)

## Summary
The run delivered the feature in one implement round: all 25 ACs MET after one verify fix round, architecture review clean on the first pass, verdict INCOMPLETE only for two listed PARTIALs and the PR note C6. It cost **39.4M input tokens processed** across 10 agents, about half of the project-context run (76.8M). Most of that saving came from applying the earlier recommendations: small per-stream implementers, fresh fix agents, questions relayed by the main session. The biggest problem is that **the plan had a design flaw** (AC26: the readiness gate counts the index job that emits the event as "busy", so the auto-run could veto itself). plan-verifier caught it by analysis, because no test exercised the wiring. The **design images again reached the plan only by name**, so the main session found 4 layout differences (D1–D4) in the browser. Context: the project-context retro rules (design files, the planner's shell shape and Design field) were committed in d0c0bb0 at 23:16, after this spec (22:35) and plan (22:54) were written, so spec-creator and the planner ran without them. The remaining gaps: temp-path design citations, who copies the images, the main session's briefs, and a missing wiring-test rule for cross-module triggers. All 8 recommendations were applied after the retro (see the table).

## Metrics

| Agents | Turns (API calls) | Input processed | of it cache reads | Output | Tool errors |
| --- | --- | --- | --- | --- | --- |
| 10 | 354 | 39.42M | 37.96M (96%) | 397.6K | 19 |

| Who | Runs | Turns | Input processed | Share | Output | Wall time |
| --- | --- | --- | --- | --- | --- | --- |
| main 8b258d06 (spec chat) | 1 | 23 | 2.75M | 7% | 12.4K | 27m28s |
| main 124efb3c (plan + run) | 1 | 59 | 9.32M | 24% | 31.0K | 1h10m |
| ↳ main while agents ran (both) | | 61 | 8.99M | 23% | 33.4K | |
| implementation-planner | 1 | 71 | 9.42M | 24% | 115.6K | 17m28s |
| implementer | 5 | 97 | 9.35M | 24% | 144.0K | 17m46s |
| plan-verifier | 2 | 68 | 6.08M | 15% | 40.3K | 8m04s |
| spec-creator | 1 | 28 | 2.16M | 5% | 48.9K | 17m14s |
| architecture-reviewer | 1 | 8 | 325.5K | 1% | 5.4K | 52s |

By model: Opus 5.5 — main 12.07M + spec-creator, planner, verifiers 17.66M = 29.7M (75%). Sonnet 5.5 — implementers + architecture-reviewer 9.68M (25%).

- **Input processed** = input + cache writes + cache reads over every API call: the cost driver (turns × context). Cache reads are cheap per token but dominate the volume.
- **Ctx first→peak**: context at the first and the largest call. A peak > ~150K or a 10× growth means the agent should have been split or briefed tighter.
- **hook-denied**: a wasted turn on a command the agent's hook forbids.

## Order and timeline

```mermaid
gantt
  dateFormat x
  axisFormat %H:%M
  section main
  spec chat 8b258d06 : 1796414903389, 1796416550971
  plan + run 124efb3c : 1796416612480, 1796420821779
  section spec-creator
  #1 Spec : 1796414918034, 1796415952319
  section implementation-planner
  #2 Plan : 1796416627296, 1796417675311
  section implementer
  #3 W1 contracts : 1796419153477, 1796419187288
  #4 W2 server : 1796419195497, 1796419772425
  #5 W3 client : 1796419195503, 1796419461376
  #6 W3 design fixes D1–D4 : 1796419947484, 1796420045952
  #9 W2 fix AC26 : 1796420465657, 1796420556792
  section architecture-reviewer
  #7 Review r1 : 1796420076325, 1796420128651
  section plan-verifier
  #8 Verify : 1796420134243, 1796420450875
  #10 Re-verify : 1796420609260, 1796420776840
```

The order matched plan §6: W1, then W2 ∥ W3 (started 1 s apart), then the join in the main session. One difference: architecture-reviewer (#7) and plan-verifier (#8) ran serially, although §6 says they run in parallel. Because the review took 52 s, the loss is under a minute. The idle gaps are all human: 2 min for the plan questions, and 20 min between the commit (22:58) and `/run-plan` (23:18). The first "Run /run-plan" failed: the Skill tool refuses `disable-model-invocation` skills, so the user had to type the command. The orchestrator held 23% of tokens. The main context of 124efb3c started at 100K (the spec was @-attached, 30K) and grew to 220K by the end. The user had raised autocompact to 1M.

## Agents

### #1 spec-creator — Spec for Onboarding Generator (Opus, 28 turns, 30.6K→124.9K, 2.16M)
- **Easy:** moderate cost. The clarification loop worked as the root INSIGHT prescribes: the main session asked the questions with AskUserQuestion (2 calls) and sent the answers back by SendMessage.
- **Hard:** 2 hook-denied (`cd`, `git -C <path>`), 1 missing-path. The devdigest MCP was unreachable (no dev stack), so the live state was not checked.
- **Missed:** the draft carried a remark about the Settings text "Sync generated docs to a folder", which is outside this feature. The user asked where it came from and had it removed (22:32, 22:35).
- **Duplicated:** read `contracts/platform.ts` 3 times.
- The design images were cited by session-temp paths, not saved in the repo (see #2, #6).

### #2 implementation-planner — Plan (Opus, 71 turns, 24.7K→204.9K, 9.42M — the most expensive agent)
- **Hard:** the context peaked at 205K. It made 70 Bash calls and no Grep/Glob calls, reading 55 unique files through `cat`/`sed`. 4 commands failed on zsh `no matches found: --include=*.ts` (unquoted glob), plus 1 hook-denied `xargs`.
- **Hard (brief):** the main session's brief said "You are read-only. Return the COMPLETE plan.md content … so the main session can save it verbatim". The agent's own definition allows it to write `plan.md` (hook-enforced). The result was a **92.7K-char report**: the whole plan plus a summary. The main session saved it from the persisted tool-result file with Bash, so the 92K never entered the main context, but it cost an extra hop.
- **Hard:** AskUserQuestion was unavailable again, so Q1–Q3 came back in the summary and the main session asked them (1 call, ~2 min). That is the expected pattern now.
- **Missed:** plan §3 defined readiness as "an active `repo-intel-index` job → not_ready", while AC26's auto-run fires from inside that same job. That self-veto is the AC26 NOT MET finding. The plan also never cites `design/*.webp`; it has 0 references.

### #3 implementer — W1 contracts (Sonnet, 5 turns, 34 s, 0.22M)
- **Easy:** a 4-line brief, no errors, DONE. Removed the old unused `Onboarding*` DTOs (listed deviation).

### #4 implementer — W2 server S2–S9 (Sonnet, 42 turns, 22.6K→187.8K, 5.16M)
- **Easy:** no tool errors, DONE in one round. Loaded only 2 skills (onion-architecture, fastify-best-practices).
- **Hard:** the peak context of 188K is over the 150K mark for 8 steps in one agent.
- **Missed:** its own handoff said "no end-to-end test of registerIndexJobHandlers + indexEvents". That is exactly where the AC26 race lived.

### #5 implementer — W3 client S10–S15 (Sonnet, 24 turns, 22.6K→159.5K, 2.72M)
- **Easy:** DONE in 4.5 min.
- **Hard:** 4 skills loaded up front. 2 command-failed: one real failing `buildMermaid` test, fixed; one test importing `@testing-library/user-event`, which the client does not have, so it fell back to `fireEvent`. That is why S14.tests (keyboard, NFR7) stayed PARTIAL.
- **Missed:** layout drift from the design (D1–D4). It read only `design/1.webp`, found through the run.md header, not through the plan.

### #6 implementer — W3 design fixes D1–D4 (Sonnet, 17 turns, 66.6K peak, 0.90M)
- **Easy:** a fresh fix agent with a precise 1.9K brief (finding, design path, allowed fix, checks). No errors, and it passed the main session's browser re-check.

### #7 architecture-reviewer — round 1 (Sonnet, 8 turns, 52 s, 0.33M)
- **Easy:** PASS with 0 findings, all 5 gates green.
- **Hard:** 1 hook-denied, a `( … )` subshell wrapper.

### #8 plan-verifier — Verify (Opus, 42 turns, 12.4K→176.8K, 5.10M)
- **Easy:** high value. It found AC26 NOT MET by analysis of the call chain (JobRunner → `watched()` → `InProcessIndexEvents` → `isRepoBusy`), with file:line evidence, and named the plan as the root cause.
- **Hard:** peak context 177K. 26 Reads plus 34 Bash, and an 18.3K-char report, close to the 20K limit. 2 hook-denied: `; echo X=$?` chains and `2>/dev/null`.

### #9 implementer — W2 fix AC26 (Sonnet, 9 turns, 0.36M)
- **Easy:** a fresh agent with a 1.5K brief. It added `jobId` to the event and `excludeJobId` to `isRepoBusy`, plus a test.
- **Duplicated:** read `onboarding-service.test.ts` 4 times and `repo-intel-first-index.test.ts` 3 times. That is normal while writing a test.

### #10 plan-verifier — Re-verify (Opus, 26 turns, 12.5K→47.5K, 0.98M)
- **Easy:** a scoped re-verify. AC26 → MET.
- **Hard:** 2 hook-denied, both `vitest run 2>&1 | grep/tail`.
- **Duplicated:** re-ran the client typecheck and tests that #8 had run. That is an intended re-run after a fix, but the AC26 fix touched only server/, so the client suite was not needed.

## Duplication
- **Spec → plan re-reading:** spec-creator and planner both read `platform.ts`, `context.ts`, `knowledge.ts`, `repo-intel/types.ts`, `ranking.ts`, `app-shell/helpers.ts`, `nav.ts` and `onboarding.json`. That is expected, because the spec cites the files and the planner verifies them. It is cheap compared with the planner's 55 unique reads.
- **plan.md** was read by the main session, 3 implementers and both verifiers. It is the shared source by design. At 90K chars, every implementer pays for it, although each stream uses about a third.
- **Checks:** the main session's join ran the full gates, then #8 re-ran them, then #10 re-ran the client typecheck and tests. The verifier re-runs are intended; the client re-run in #10 was unneeded (server-only fix).
- **Skills:** W3 loaded 4 skills and W2 loaded 2. No unused skills stand out.

## What the agents missed
| Item | Found by | Gap in |
|------|----------|--------|
| AC26 auto-run vetoed by its own index job (timing-dependent) | plan-verifier #8 (analysis) | plan §3 readiness definition; no wiring test step (W2 flagged the missing test itself) |
| D1–D4 layout, diagram colours, icons, raw backticks in reasons | main session, browser vs design | design images not in the repo at spec/plan time; plan UI steps don't cite them; no design check in any agent |
| S14.tests keyboard test (NFR7) | plan-verifier | client has no `@testing-library/user-event`; the plan assumed keyboard tests were possible |
| S15.change header action only with a tour | W3, a listed deviation | plan vs empty-state layout; the user still has to accept it |
| C6 PR note for vendored `nav.ts` | plan-verifier, NOT VERIFIED | belongs to PR time, not the run |
| Settings "Sync generated docs" remark in the spec | the user | spec-creator scope |

The main session did NFR4 (827 ms) and NFR7 (Tab order, focus ring, Enter/Space) itself in the browser. No agent can, because of hooks and the lack of a browser.

## Human interventions
8 messages after the first agent started.
- **Decisions (expected):** approve the spec and drop the out-of-scope item (22:35). Launch the planner (22:36). Answer Q1–Q3. Commit (22:57). Start `/run-plan` (23:18, typed twice because the Skill tool refuses it).
- **Corrections (gaps):** 1, "where did you see 'Sync generated docs to a folder'?" (22:32), a spec-scope issue.
- **Session hygiene:** `/autocompact 1000000` (23:06), a sign that the main context was growing. It reached 220K by the end.

There were no user fixes after the last agent. The D1–D4 drift was caught by the main session's own design check, not by the user (in project-context the user caught it).

## Recommendations
| # | Priority | Target | Change | Evidence | Expected effect |
|---|----------|--------|--------|----------|-----------------|
| 1 | high | `.claude/agents/spec-creator.md` + `.claude/skills/spec-writing` | When the brief lists design images, copy them to `docs/features/<slug>/design/` first and cite the repo paths in Inputs and the ACs. | Spec cites "design 1.webp" with session-temp paths; the planner brief needed new temp paths; /run-plan copied them only at preflight; D1–D4 fix round (#6); same as project-context retro #11 | The planner and W3 see the design; the D-round shrinks or disappears |
| 2 | high | `.claude/agents/implementation-planner.md` | Every UI step lists the `design/*.webp` files it implements, plus a "design deltas" line (what is out of scope, e.g. Share link). | plan.md has 0 `webp`/`design/` references; W3 read 1.webp only via run.md | W3 builds to the picture in round 1 |
| 3 | high | `.claude/agents/implementation-planner.md` (plan template, Verification) | For every event, hook or listener that triggers work across modules, add a wiring test step that runs the real emitter with the real readiness/busy check, and check readiness rules against the trigger's own job. | AC26 NOT MET: the §3 readiness gate counted the emitting `repo-intel-index` job; W2 handoff "no end-to-end test of registerIndexJobHandlers + indexEvents" | Catches self-veto/race designs at plan or implement time, not verify; saves a fix + re-verify round (~1.3M) |
| 4 | medium | `.claude/agents/README.md` (launch notes) / root `CLAUDE.md` agent map | State that implementation-planner writes `plan.md` itself; a brief must not call it read-only or ask for the plan in the report. | Brief #2: "You are read-only. Return the COMPLETE plan.md content…"; 92.7K-char report saved via Bash | Report ≈ 3K summary; one hop fewer; no risk of a truncated save |
| 5 | medium | `.claude/agents/implementation-planner.md` | Use Grep/Glob/Read for search and reading (no `cat` chains, quote `--include='*.ts'` globs, no `xargs`), and stop exploring once each AC has a cited file. | 70 Bash / 0 Grep; 4 zsh `no matches found: --include=*.ts`; 1 hook-denied `xargs`; peak 205K, 9.42M (the most expensive agent) | −5 wasted turns; lower peak context |
| 6 | medium | `.claude/agents/hooks/check-bash.mjs`, `plan-verifier.md`, `architecture-reviewer.md` | The hook accepts `pnpm [-s] typecheck`, `npx -y pnpm@10 [-s] typecheck` and `npx -y pnpm@10 exec vitest run`; the prompts forbid `( … )` subshells and `$?` probes. | Replaying the full denied commands through the hook: the causes were `pnpm -s typecheck`, `npx -y pnpm@10 exec vitest run` (#8, #10) and a `( … )` subshell (#7), not the `;` or `2>&1 \| tail` wrappers | −5 wasted turns per run |
| 7 | low | `/run-plan`, `plan-verifier.md`, `.claude/agents/README.md` | Re-verify re-runs the checks of the packages the fix touched (all packages only if it touched `vendor/shared` or reviewer-core). The README diagram now shows review → fixes → verifier in sequence. That order is intended (the verifier must see the final code); the planner template already says so, and this plan's §6 "parallel" predates it. | #10 re-ran the client typecheck and tests after a server-only fix; #7 → #8 serial | ~0.3M tokens per re-verify |
| 8 | low | `.claude/agents/spec-creator.md` | Keep remarks about unrelated UI text (other pages' strings) out of the spec; at most one line under "For others". | User 22:32 "Where did you see 'Sync generated docs to a folder'?" → removed | One correction fewer in spec review |

Applied 2026-12-04 (uncommitted): #1 spec-creator.md + spec-writing §5 + README launch notes (the main session copies images; spec-creator cannot write `design/`). #2 was already in the planner (Design field + checklist, d0c0bb0); a temp path now counts as "Spec changes needed". #3 planner §1 step 11 + checklist. #4 README launch notes + planner guard. #5 planner shell shape. #6 hook + tests (289 pass). #7 run-plan + plan-verifier §4a + README diagram. #8 spec-creator §3.

## Insight candidates
Both were recorded (client/INSIGHTS.md Tool & Library Notes, root INSIGHTS.md What Doesn't Work).
- **client** · writing a keyboard-interaction test (Enter/Space, Tab order) for a client component · `@testing-library/user-event` is not a client dependency, so the import fails and implementers fall back to `fireEvent` clicks, which leaves NFR keyboard items PARTIAL → plan keyboard ACs as a browser check in the main session, or add user-event as an explicit plan step, because a test-only agent cannot add the dependency · onboarding-generator W3 report, verify S14.tests PARTIAL.
- **root** · a cross-module trigger (in-process event emitted at the end of a JobRunner handler) gated by "repo busy = an active job of kind X" · the emitting job is itself still `running` in `jobs` when the listener runs (JobRunner marks it `done` after two more DB round-trips), so the gate can veto the run it is meant to start → exclude the emitting job id (pass `jobId` in the event) or ignore that kind in the triggered path, because unit tests with faked `busy=false` pass while the real path is timing-dependent · server/src/platform/jobs.ts:67-86, onboarding fix W2 r1.

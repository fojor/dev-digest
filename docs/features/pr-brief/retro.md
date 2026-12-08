# PR Brief — workflow retro

Run: 2026-12-05 · Sessions: a4618761 · Branch: lab-05 · Mode: multi-agent (W1 → W2 ∥ W3; rev 3 delta W4 → W5 ∥ W6) · Prompts @ bc51049

## Summary
The feature shipped in two passes in one session: `/run-plan` for spec rev 2 (S1–S14) ended with plan-verifier
INCOMPLETE, and then a requirement change ("hide PR Brief without a key") went through spec-creator →
implementation-planner → 4 implementers → review → verifier (S15–S20). It ended with PASS: 41/41 ACs, 28/28
constraints, and nothing escaped after the run. Cost was 57.6M input processed (1.40M per AC). The
**orchestrator alone took 42%**, more than all 13 implementers together, because it held the whole run and
the rev-3 loop in one context. The biggest quality gap: UI condition and placement defects (AC24 banner gate,
AC34 marker, a test proving an absence without the state that would show it) passed the implementers' own
tests and were caught only by the browser check and plan-verifier. Top proposal: P3 (implementer self-check
of each UI AC's condition and placement words).

## Metrics
- Totals: 24 agents · 491 turns · **57.56M input processed** (96% cache reads) · 401.2K output · 11 tool errors · 4h11m wall (of which ~2h50m was idle waiting for the user between the passes).
- Tokens per AC (41 ACs): 1.40M all / 815K agents only.
- Lines written by agents: 6.5K (+6.0K estimated via Bash; heuristic) → 5.2K agent tokens per line.
- First pass: **no**. plan-verifier went INCOMPLETE → INCOMPLETE (pass 1); INCOMPLETE → PASS (rev 3): 4 verifier runs.
- Fix agents: 10, with an 8% token share. Orchestrator after the last agent: 1.13M (2%).
- Split by role: main 24.13M (42%) · implementer 14.86M (26%) · plan-verifier 9.42M (16%) · implementation-planner 6.06M (11%) · spec-creator 2.05M (4%) · architecture-reviewer 1.04M (2%).
- By model: opus (main) 24.13M · opus agents 17.53M · sonnet agents 15.90M.

## Order and timeline
```mermaid
gantt
  dateFormat HH:mm
  axisFormat %H:%M
  section pass 1 (rev 2)
  W1 contract           :11:11, 1m
  W2 server ∥ W3 client :11:11, 7m
  join fixes r1 r2      :11:21, 13m
  arch review r1 r2     :11:35, 17m
  verifier + re-verify  :11:51, 10m
  section rev 3
  spec-creator ×2       :14:52, 8m
  planner ×2            :14:59, 9m
  W4, then W5 ∥ W6      :15:08, 4m
  arch review           :15:14, 1m
  verifier, fix, re-verify :15:15, 7m
```
The order matched plan §6 both times: the contract stream ran first, then server and client in parallel.
The gaps inside each pass were the main session's own work (join checks, browser checks, triage). The
2h50m gap between the passes was the user's review time, not idle agents.

## Agents
### #2 implementer — W2 server module (sonnet, 34/80 turns, 23K→170K, 4.15M; normal)
Hard: nothing notable. Missed: B1 (a first failure with no stored brief kept no `last_failure`) and B2 (`no_api_key` logged 1 request). It followed plan §3 as written (see P6). Its report flagged the weak E29/E15 tests and the missing NFR7 spy itself; S18/S17 closed those later.

### #3 implementer — W3 client UI (sonnet, 44/80 turns, 23K→202K, 5.85M; hard (size))
Hard: 7 steps and 42 files in one stream. This is the largest single agent cost (39% of implementer tokens) → P5. Missed: D1 (the AC24 banner also required a stored brief), D2 (focused line under the sticky header; layout only shows in a browser), AC34 placement (found by the verifier). Easy: tests and lint green on the first try.

### #4–#7, #9, #12, #23 implementer fixes (sonnet, 3–8 turns, peaks ≤ 46K; easy)
Fresh fix agents with short briefs stayed cheap (83K–320K each). This works as designed.

### #8, #10, #21 architecture-reviewer (sonnet, 4–10/40 turns; easy)
One SUGGESTION (A1, a deep relative import), fixed. Hook denials: 2 for subshell / `$( … )` / shell variables, although the prompt forbids subshells → P4.

### #11, #13, #22, #24 plan-verifier (opus, 9–35/50 turns, peak ≤ 166K; normal/easy)
They caught what the join missed: AC34 placement, S4.change (plan text versus accepted fixes), test gaps, and a test that could not fail (S20). They also flagged browser items the orchestrator had not recorded (#11: 5 items; #22: 3), → P7. #13 had 1 hook denial (`date`) → P1.

### #14, #15 spec-creator (opus; normal/easy)
#14 had no AskUserQuestion as a subagent, so it wrote revision 3 on its recommendations and returned OQ16–OQ19. The main session asked, and #15 recorded the answers (241K). The user picked every recommendation. 1 edit-mismatch on a `\uXXXX` text.

### #16, #17 implementation-planner (opus; hard (size) / easy)
#16: 43 turns, peak 191K for a delta plan. It re-read the done S1–S14 code (brief.service, tests, container) to plan on top of it. 1 hook denial (`cd`), and Grep was unavailable → P2. #17 only recorded Q4 (188K), the cost of no AskUserQuestion in a subagent.

### #1, #18 contract streams; #19, #20 rev-3 streams (sonnet; easy)
With ≤ 3 steps per stream, peaks were ≤ 114K and no fixes were needed except the S20 test.

### main (orchestrator) — 132 turns, 24.13M (42%)
It ran the join checks and all browser and design checks itself (23 browser batches), which found 5 defects. Its cost driver is the context it carried: about 180K per turn by the end, because the rev-3 loop (spec, plan, run) continued in the context of the finished run → P8. It also caused one avoidable user turn: its closing question "revert the risk_brief model setting to the default?" read as a question about which model the feature uses ("Потрібно використовувати модель … в сеттінгах feature model").

## Escapes
| Source | Item | Real? | Should have been caught by | Proposal |
|--------|------|-------|----------------------------|----------|
| post-run commits / pr-self-review / CI / PR | none: nothing committed yet, no PR | — | — | re-check after the PR |
| in-run, join browser check | B1 first failure without a row lost (AC22) | real, plan-level | implementation-planner (§3 contradicted AC22) | P6 |
| in-run, join browser check | B2 `requests: 1` on no_api_key | real, minor | implementer W2 (Q2 said answered requests only) | — (now NFR12) |
| in-run, join browser check | D1 AC24 banner gated on a brief | real | implementer W3 self-check | P3 |
| in-run, join browser check | B3 summary cut mid-word | real | implementer W2 (cap sliced after the sentence cut) | — (now tested) |
| in-run, join browser check | D2 focused line under sticky header | real, layout | browser only | — (join check worked) |
| in-run, plan-verifier | AC34 marker not next to the refresh control | real | implementer W3 self-check | P3 |
| in-run, plan-verifier | S20 AC37 test could not fail | real (test) | implementer W6 self-check | P3 |
| user | "hide PR Brief without a key" | decision, not a defect | — | — |

Escapes after the run: **0** (not yet committed; re-run `escapes.mjs` after the PR to update).

## Previous proposals — did they work?
No trend log existed (`docs/features/retros.md` is created by this retro), so there is no baseline.
The implementer rule "edit only via Edit/Write" (bc51049) held: C20 was verified from 12 transcripts, with no repo file written through Bash.

## Proposals
| ID | Priority | Target | Change | Evidence | Expected effect (metric) | Status |
|----|----------|--------|--------|----------|--------------------------|--------|
| P3 | high | implementer.md §5 | Self-check each UI AC's condition (WHILE/WHERE/IF) and placement words against the render code; an absence test must render the state that would show X | D1, AC34, S20.tests passed own tests | UI defects caught before join (Fix agents, first pass) | applied |
| P7 | medium | run-plan SKILL.md §2 | Record every browser Verification item in the join row as ok / not run (why) | #11 V-browser PARTIAL (5 items), #22 NOT VERIFIED (3) | No verifier round lost to unrecorded evidence | applied |
| P8 | medium | run-plan SKILL.md Summary | A requirement change after the run goes to a fresh session | main 24.13M = 42% of the run | Orchestrator share < 30% | applied |
| P5 | medium | implementation-planner.md | Cap one stream at ≤ 5 steps / ≤ 25 files; split big UI streams by folder | W3 hard (size): peak 202K, 39% of implementer tokens | No implementer peak > 150K | applied |
| P6 | medium | implementation-planner.md | For each failure AC, state what is stored/shown when no earlier record exists | B1 / S4.change / spec AC40 | Plan–spec conflicts found at planning time | applied |
| P4 | medium | architecture-reviewer.md §2 | Name `$( … )` and shell variables as denied, in bold | #8, #21 hook denials despite the rule | Hook denials −2 | applied |
| P2 | medium | implementation-planner.md | No `cd` (absolute paths / `git -C`); `grep -rn` via Bash when Grep is unavailable | #16 denial + "No such tool available: Grep" | Hook denials −1 | applied |
| P1 | low | hooks/readonly-bash.mjs (+ test) | Allow read-only `date` | #13 denial | Hook denials −1 | applied |

## Insight candidates
- root: the `risk_brief` default (OpenAI gpt-4.1) fails on a machine with only an OpenRouter key, and `deepseek-v4-flash` returns answers the brief schema rejects. Use OpenRouter `openai/gpt-4.1` for local browser checks.
- server: integration tests without a key must build the app with `MockSecretsProvider` and without the LLM override, otherwise `hasLlmKey` is true (an injected provider) or reads the real secrets file.
- client: a deep-link target must read its one-time focus props into `useState` at mount, because the caller clears them from the URL one render later.
- client: settings-dependent visibility should be latched once per mount from the first successful load, so a refetch or POST response never hides a block mid-use.

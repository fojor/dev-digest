# Multi-Agent Review — implementation run

Plan: docs/features/multi-agent-review/plan.md · Spec: docs/features/multi-agent-review/spec.md · Branch: multi-agents-review · Mode: multi-agent · Started: 2026-12-15

Design files: docs/features/multi-agent-review/design/{configure-run-empty,configure-run-selected,pr-page-agent-picker,results-columns,results-tabs-detail}.png

## Stages
| Stage | Status | Rounds | Result |
|-------|--------|--------|--------|
| implement | done | 1 | W1–W5 DONE |
| join | done | 0/2 | all green except server `.it` reviews.it timeouts — pre-existing (same 2–3 timeouts at HEAD d502e70 in a clean worktree), not fixed · design: not run · browser row / S15: not run (see below) |
| review | done | 2/3 | r1 PASS · WARNING 1 (A1) → fixed · r2 PASS, 0 findings · client join re-run green (typecheck, 627 tests, eslint) |
| verify | in progress | 1/2 | r1 INCOMPLETE (hit 50-turn limit, resumed once to write the report) · AC 37 MET / 2 PARTIAL / 1 NV · 0 NOT MET → fix AC10, C10 done; AC38 blocked (vendored TabDef.label string-only → design decision) · r2 re-verify INCOMPLETE: AC 38/40 MET, AC38 PARTIAL, AC19 NV; C 20/21 · stopped |
| docs | skipped | | --docs not given |

## Streams
| Stream | Status | Deviations | Not verified | Handoff → Tests |
|--------|--------|------------|--------------|-----------------|
| W1 (S1) | DONE | none | eslint on contracts (none planned); server typecheck: 7 errors in llm adapters (anthropic.ts/openai.ts), not from W1, pre-existence unconfirmed | none (S1 has no tests) |
| W3 (S7–S9) | DONE | TruncatedName drops optional `as` prop; client node_modules symlinked to main checkout temporarily (removed) for checks | full client suite/typecheck/eslint (join); only frontend-ui-architecture skill loaded; TS2742 in components/eval/* attributed to the symlink | useMultiAgentFindingAction / useStartMultiAgentRun invalidation lists partly asserted |
| W4 (S10–S11) | DONE | old runAll/per-agent dropdown items removed (runReview.runAll key now unused); 2 test appends via Bash heredoc; temp node_modules symlink (removed) | keyboard/a11y browser check (C15 → S15); outside-click close untested | PrDetailHeader → dropdown wiring not tested |
| W2 (S2–S6) | DONE | migration 0022_icy_dust.sql + backfill; ran_at staggered 1 ms per agent run for order; Review/ReviewDto gained agent fields; empty agent_ids → InvalidRunRequest | `pnpm db:migrate` on dev DB (no DATABASE_URL); E17 10+ agents, NFR4 (S15); reviews.it flaky under load (passes on re-run and at HEAD); typecheck: 7 errors in reviewer-core/src/llm + adapters/llm (missing openai/zod modules) | concurrent double-click start (advisory lock); agent_deleted for legacy rows; Compose path not covered by executor/trace tests |
| W5 (S12–S14) | DONE | +1 key results.loadErrorTitle in W3's multiAgent.json; step-2 heading always rendered with empty state; temp node_modules symlink (removed) | pnpm typecheck (no node_modules); full suite/eslint (join); keyboard/focus/runtime-contract browser checks (S15); AC38 tab labels not truncated (vendored Tabs) | StatusAnnouncer render, 12-agent scroll, useNow untested |

## Join checks (2026-12-15)
Setup: worktree had no client/ or reviewer-core/ node_modules → `npx -y pnpm@10 install --frozen-lockfile` (client), `npm ci` (reviewer-core); no lockfile changed. The 7 server typecheck errors reported by W1/W2 were the missing reviewer-core deps — gone.

| Package | Command | Result |
|---------|---------|--------|
| contracts | `./scripts/check-contracts.sh` | pass (in sync; 2 runtime-imported checked) |
| server | `pnpm typecheck` | pass |
| server | `vitest run --exclude '**/*.it.test.ts'` | pass — 93 files, 761 tests |
| server | `npx eslint .` | pass |
| server | `vitest run .it.test` | 19/21 files pass; full-suite run flakes skills.it / conventions-skill-review.it (both pass alone); reviews.it fails 2–4 timeouts (10 s) alone — identical at HEAD → pre-existing |
| client | `npx -y pnpm@10 typecheck` | pass |
| client | `npx -y pnpm@10 test` | pass — 128 files, 627 tests |
| client | `npx eslint .` | pass |
| mcp | `npm run typecheck` | pass |
| client (browser) | open `/repos/<id>/multi-agent` + results page in dev build | not run — :3000/:3001 are held by the user's dev stack from the main checkout (/Users/bober/POC/dev-digest), shared dev DB lacks migration 0022, no browser tool in this session |

S15 (all not run, same reason; also needs a real model key and paid runs): (1) NFR4 table + AC15 — not run · (2) keyboard NFR5 — not run · (3) AC38 long name / AC39 10-agent scroll — not run · (4) NFR6 announcer, E17 one stream, NFR1 ≤2 s — not run · (5) AC19 trace, NFR9 no key strings — not run.
Design check vs docs/features/multi-agent-review/design/*.png — not run (same reason).

## Findings
| ID | Round | Severity | Rule · location | Decision | Fixed in round |
|----|-------|----------|-----------------|----------|----------------|
| A1 | 1 | WARNING | fe/deep-relative-import · client/…/multi-agent/[runId]/_components/{AgentColumns/…/AgentColumn.tsx:8-9, AgentTabs/…/AllFindingsTab.tsx:6, AgentTabs/…/AgentSummaryCard.tsx:8-9} | fix (W5) — helpers/constants moved to multi-agent/[runId]/, @/ alias imports | 1 |

Note (out of reviewer scope, unverified): multi-agent SSE handler reads run status before attaching onDone listeners — a run finishing in that gap could leave the stream open. Listed for the user.

## Verification
r1 (2026-12-15): INCOMPLETE · AC 37/40 MET, PARTIAL AC10, AC38; NOT VERIFIED AC19 · NFR/UT 9/14 · C 19/21 (C10 PARTIAL, C15 NV) · S 50/57.
- implementer (W5, fix round 1): AC10 cost "no estimate" (ConfigureRunView/helpers.ts:19-24), AC38 tab labels untruncated (AgentTabs.tsx:28-39), C10 stray "use client" (AgentColumns.tsx:1)
- test-writer (on hold): S5.tests trace stats; S6.tests 2-agent SSE settled+held, rename on /reviews, originals unchanged; S13.tests E6 all-failed, AC38 title
- user: S15 (1)–(5), client browser row; reviews.it timeouts — orchestrator already reproduced at HEAD d502e70 in a clean worktree (join)
r2 re-verify (2026-12-15): INCOMPLETE · AC10, C10 now MET · AC38 PARTIAL (owner: user / implementation-planner — allow `label: string | ReactNode` in vendored Tabs, or a local tab list in AgentTabs) · AC19, C15, S15, browser row NOT VERIFIED (user) · test gaps S5/S6/S13 (test-writer, on hold). Plan Status left `in progress`.

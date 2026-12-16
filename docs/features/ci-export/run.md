# Export a review agent to CI — implementation run

Plan: docs/features/ci-export/plan.md · Spec: docs/features/ci-export/spec.md · Branch: export-to-ci · Mode: multi-agent · Started: 2026-12-15
Design: docs/features/ci-export/design/{6,7,8,9,10}.png

## Stages
| Stage | Status | Rounds | Result |
|-------|--------|--------|--------|
| implement | done | 1 | W1–W7 DONE (W2, W6 reported PARTIAL: deps missing → installed by orchestrator; W6 fix r1) |
| join | done | 2 | repo check-contracts ✓ · agent-runner typecheck ✓ test 33/33 ✓ build ✓ import-grep=1 (ncc builtin `module` shim, accepted) · server typecheck ✓ unit 836/836 ✓ eslint ✓ .it 133/136 — 3 timeouts in reviews.it/skills.it, same reviews.it timeouts at HEAD d502e70 in a temp worktree (pre-existing; skills.it passes alone) · client typecheck ✓ test 618/618 ✓ eslint ✓ · r1: J1/J2 W6 ci.test.tsx (test defects) fixed; J3 W7 CI tab unreachable (AgentDetailView VALID_TABS lacked 'ci' — file outside impact map) fixed · design: 2 differences (D2 trigger chips, D3 secrets description+ready badge, Configure) → fixed r2; kept per AC2 (GHA only), AC44 (unknown); not in spec: Install 'setup docs' link, green 'Active in 0 repos' · browser (branch on :3100/:3101, DB devdigest_ci_export): NFR7 ok (keyboard open, Tab trapped, Escape closes, focus → Add to CI, 'Step 2 of 4, Preview' announced) · NFR8 partial — wizard badges ok light+dark; installation/run state badges not run — no installations/runs without a real GitHub install · NFR3 not run — seeded agents have ≤4 skills · Install not clicked (would call real GitHub) |
| review | done | 1/3 | PASS r1 · CRITICAL 0 · WARNING 0 · SUGGESTION 0 (3 low-confidence candidates dropped by the reviewer: ci/index.ts runtime import of platform/ci-adapters; services return contract DTOs; AgentDetailView deep import of AgentEditor/constants) |
| verify | stopped | 1/2 | FAIL — F1 (C5/S2 import-grep=1 + split chunk; plan amendment or bundling change) and F2 (sync cursor loses in-progress runs; string date compare re-rejects boundary run) route to implementation-planner; F3 test gaps → test-writer (on hold). Verifier hit its 50-turn limit once and was resumed to write the report (not a re-run). |
| docs | skipped | | --docs not given |

## Streams
| Stream | Status | Deviations | Not verified | Handoff → Tests |
|--------|--------|------------|--------------|-----------------|
| W1 (S1) | DONE | yaml ^2.9.1 (pnpm add warned 'ignored build scripts'); legacy CI DTOs removed (no consumers) | eslint; server typecheck red in W3 files (port change) + reviewer-core node_modules (C6) | ci-export.ts DTOs have no schema tests |
| W2 (S2) | DONE (reported PARTIAL: no node_modules; orchestrator ran npm ci reviewer-core + pnpm i --frozen-lockfile agent-runner, then typecheck ✓ · test 33/33 ✓ · build ✓) | tests in new index.test.ts (allowed) | import grep = 1: ncc ESM shim `import {createRequire} from "module"` (builtin, no external dep); split chunk dist/300.index.js = node-domexception, only via openai's deprecated fileFromPath (unused) | missing pull_request.head.sha not tested |
| W3 (S3, S4) | DONE | octokit commitFiles/openPullRequest/findOpenPr now throw ExternalServiceError {status, githubMessage, rateLimited}; YamlCodec/RunnerBundle interfaces declared next to adapters; MockGitHubOptions.failOn; one sed -i on a test file (reverted) | db:migrate not run; full server suite (join) | none listed |
| W6 (S9–S11) | DONE after fix r1 (reported PARTIAL: no client node_modules; orchestrator ran pnpm@10 install --frozen-lockfile; J1 2 test defects in ci.test.tsx (jsdom Blob.text, missing waitFor), J2 eslint import type → fixed by new implementer) | ciTab.heading → 'CI deployment'; extra keys runs.table.caption, runs.unreachableNever, blockMergeHint; NAV new GLOBAL group (P3); useAutoSync returns the mutation | useAutoSync interval untested | useAutoSync timing, ErrorState path |
| W4 (S5, S6) | DONE | PINNED_ACTIONS SHAs written from memory (gh forbidden) → re-resolve (R1); extra port ResultParser + CiAgentSource.names, CiRunsRepository.lastForInstallations, CiInstallationsRepository.listByRepo/listForWorkspace (S7 implements); GhResult<T> for 4 GitHub methods; services build contract DTOs (type-only imports); one sed -i | full join suite; real yaml/GitHub | ci_replace_not_confirmed on zip; CiQueryService agentView/runsPage incl. NFR12 up_to; sync limit/ingest_after edges (possible missed in-progress run) |
| W7 (S12–S14) | DONE | added keys to W6-owned ci.json (ciTab.*, exportWizard.*); ContextTab.test.tsx tab list += ci; Install button in wizard footer; data hooks in useExportWizard; zip offered (not auto) on PR failure | NFR7 Tab order/focus return, NFR8 contrast (browser at join); real server | InstallationRow/RecentCiRuns only via CiTab.test |
| W5 (S7, S8) | DONE | makeCiYaml wrapper (lineOf undefined → 1); target_type written 'gha'; ci_runs findings/cost/source NULL (R5), read via agent_runs | reviews.it.test.ts 2–3 flaky fails (not touched by W5); full eslint . | no route test for target, 409 ci_replace_not_confirmed, 422 ci_workflow_unsafe; P1 not mutation-checked |

## Findings
| ID | Round | Severity | Rule · location | Decision | Fixed in round |
|----|-------|----------|-----------------|----------|----------------|

## Verification
plan-verifier 2026-12-15 — **FAIL** · AC 64/67 MET (1 PARTIAL NFR4, 2 NOT VERIFIED NFR3, NFR8) · C 24/25 (C5 NOT MET) · S 52/56 · R 4/5 (R4 PARTIAL)
- F1 · C5, S2.done-when · NOT MET · `grep -c` on agent-runner/dist/index.js = 1 (ncc ESM shim `import {createRequire} from "module"`, a node builtin) + extra chunk dist/300.index.js (openai fileFromPath, unused) · owner: implementation-planner (relax the check to "no non-builtin imports; unused chunks OK") or implementer (single-file 0-import bundle) — user decides
- F2 · NFR4, R4, S6.change · PARTIAL · ci-sync.service.ts:139-142 + octokit.ts:500-503: ingest_after advances to the newest processed run, so a run created earlier but still in progress is never fetched; :153 compares GitHub created_at with toISOString() (`Z` vs `.000Z`), so the boundary run is re-downloaded/re-rejected every sync · owner: implementation-planner (§3 cursor design) → implementer
- F3 · S6.tests, S14.tests · PARTIAL (test gaps) · per-reason AC15 failure + no installation written; choices kept after AC15 failure; AC17 invalidation · owner: test-writer (on hold)
- Unplanned: AgentDetailView.tsx (+test) — J3 fix (HIGH, needed for AC1); ContextTab.test, agent-runner/src/errors.ts, ci/application/views.ts, ExportWizard/types.ts — LOW
- Not verified (user): gh api for pinned action SHAs (workflow.ts:18-26, written from memory); NFR3 timing with a 20-skill agent; NFR8 state/verdict badge contrast with a real installation + run

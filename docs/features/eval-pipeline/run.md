# Eval Pipeline — implementation run

Plan: docs/features/eval-pipeline/plan.md · Spec: docs/features/eval-pipeline/spec.md · Branch: lab-06-homework · Mode: multi-agent (W1–W9) · Started: 2026-12-09

Design files: docs/features/eval-pipeline/design/01…07-*.png

## Stages
| Stage | Status | Rounds | Result |
|-------|--------|--------|--------|
| implement | done | 1 | W1 DONE · W2 DONE · W3 DONE · W4 DONE · W6 DONE · W7 DONE · W8 DONE · W5 DONE · W9a DONE · W9b DONE (W9 split into W9a S16 + W9b S17 per plan §6 note) |
| join | done | 1/2 | r1 re-check: client typecheck ok · test 114/562 ok · eslint ok · server typecheck ok · unit 90/730 ok · eslint ok · verify:l06 152 ok · .it 118/119 — reviews.it flaky (passes 2 of 3 standalone, different tests fail each time; also failed at clean HEAD per W5) · contracts ok · browser: J2, D1, D2, D3, D4 fixed r1 (D1 switcher sits at header end, not in Run eval row — needs W7 slot; accepted) · leftover: EvalCaseModal edit-mode owner name not passed by EvalsTabs (W9b) · design: 5 differences → fixed r1 · first run: root check-contracts ok · server typecheck ok · unit 90/730 ok (arch test incl.) · eslint ok · verify:l06 152 ok with OrbStack DOCKER_HOST (without it: testcontainers runtime error — pre-existing helper behaviour, agents-versions.it fails the same; env, not this diff) · .it 20 files/119 ok (reviews.it smart-diff passes too) · client typecheck ok · test 114/559 ok · eslint ok · R1 only container.ts ✓ · R2 flag H, diff = 2 script lines ✓ · browser (dev DB migrated 0020/0021, legacy rows 0; db:seed:eval → 10 confirmed cases, AC-49 ok): NAV entry ok · /eval ok · /eval/agents/:id ok · agent Evals tab ?tab=evals ok · skill Evals tab ok (host picker) · FindingCard action ok, draft persists nothing (AC-3 ok) · modal Escape ok, focus NOT trapped (D3) · chart keyboard focus / banner / compare / runs table: not run — no runs in dev DB, a real-model run needs the provider key (user's call) · design: 4 differences + J2 → fix r1 |
| review | done | 2/3 | r1 PASS · CRITICAL 0 · WARNING 1 (A1) · SUGGESTION 1 (A2) → both fixed r1; checks after fixes: server typecheck/unit 730/eslint/verify:l06 152 ok · client typecheck/test 115-564/eslint ok · contracts ok · r2 PASS, A1/A2 gone, 0 findings |
| verify | done (INCOMPLETE) | 2/2 | r1 INCOMPLETE: AC 81/82 MET (AC-48 NV) · C 23/24 (C17 PARTIAL) · S 67/68 (S2.change PARTIAL) · browser NV · 0 NOT MET; AC-48 skip-path checked by orchestrator (DOCKER_HOST→missing socket: 129 passed, 23 skipped) · S2.change → W1 fix · r2 re-verify: S2.change, AC-48, R1 MET → AC 82/82, S 68/68, C 23/24 (C17 PARTIAL → implementation-planner), browser row NOT VERIFIED (user, needs real-model runs) |
| docs | skipped | | --docs not given |

## Streams
| Stream | Status | Deviations | Not verified | Handoff → Tests |
|--------|--------|------------|--------------|-----------------|
| W1 (S1–S2) | DONE | migration names 0020_awesome_nightshade / 0021_demonic_namorita (drizzle suffix) | full typecheck/tests → join | EvalCaseUpdate rejects input; eval_* constraints (W5 it-test); note: W5 mapper must nest expectations + filter `pending` case-result status |
| W3 (S4–S5) | DONE | ReviewFinding gains optional skillId | agents-versions.it.test (Docker) → join | none; note: S7 promote must filter deleted skills |
| W2 (S3) | DONE | datasetVersionLabel(hash) only; extra helpers; ports.ts concrete (contract for S6–S10); compareRuns sorts by startedAt, caseStatuses in arg order | full suite → join; server/test/** not covered by eslint config (pre-existing) | none |
| W6 (S12–S13) | DONE | components take translated `labels` props (no useTranslations); fireEvent (no user-event); +evalQueries.all, activeRunIdOf | eval_run_active error shape (details.active_run_id) vs S9; design visual → join | useEvalMutation invalidation beyond useStartOwnerRun; ownerCases/caseLinks; query-keys.test literals |
| W4 (S6–S7) | DONE | edited W2 domain files (ports: listAll, versionNote, ownersWithCases; types: skills[].body, skillName; errors: Eval{Agent,Skill,Finding}NotFound); execute(run) not runId; +owner-config.ts, test/helpers/eval-fakes.ts; skill promote is_current = same version+body | it-tests, full suite → join | none |
| W8 (S15) | DONE (gap) | NO focus trap (vendored Modal lacks it; Escape added locally); extra InputPanel/LastRunArea/RunProgress/case-labels.ts; native textarea for aria-invalid; no Run case in create mode | browser/design; real useTranslations type vs labels translator (tests cast `as never`) | AC-7 Confirm button; RunProgress; owner-choice-on-edit |
| W7 (S14) | DONE | +eval/hooks/useDialogKeys.ts (Escape, Tab trap, initial focus — vendored Modal lacks them), +eval/test-utils.tsx, +CompareModal/ConfigChanges.tsx, +OwnerEvalOverview/{ConfirmRunDialog,labels}.ts(x); PromoteDialog replaces CompareModal while open; one `sed -i` on a test file | browser (no route until S16/S17) | hooks mocked at module level, not fetch |
| W9a (S16) | DONE | OwnerDashboardView takes ownerKind; agent switcher = vendor SelectInput; recent-runs table local, not RunsTable; skipped next/react/RTL skills | browser vs design 02/03 | AC-43 only via mocked hook |
| W9b (S17) | DONE | outside file list: AgentDetailView VALID_TABS +evals, ReviewRunAccordion passes agentId; updated 7 existing tests; FindingsPanel links query per review (not per PR); one `sed -i` on DiffTab.test | AC-78 409 eval_no_host_agent path; browser | HostAgentPicker errors; DiffTab non-empty links; Create/OpenModal failure; real EvalCaseModal integration |
| W5 (S8–S11) | DONE | +platform/eval-adapters.ts, +application/skill-eval-settings.service.ts; edited W2 types.ts (EvalRun ownerName/caseName/configNote); skills_version_changed as "name (vA → vB)" strings; deleted-owner GET cases → 404; presenter own converters; compare route = compare + 2 gets | db:seed:eval CLI on real DB; reviews.it smart-diff failure pre-existing (fails at HEAD too) | HTTP: skill eval-settings GET/PUT, run-all, dashboard details, skill promote AC-74, AC-77/78 errors, AC-55 single-case 409 |

## Join fixes (round 1)
| ID | What | Owner |
|----|------|-------|
| J2 ✓r1 | AC-42: /eval lists all 5 agents; plan/spec: only owners with eval cases (`EvalDashboardService.workspace`) | W4 |
| D1 ✓r1 | design 03: owner page header lacks the subtitle (runs count · case count) and puts the agent switcher on its own row, not in the header action row with Run eval | W9a |
| D2 ✓r1 | design 05/07: Evals tab "Eval cases" header lacks the "N / M passing" chip and "Run all evals" button (AC-15 wording) and the "View full dashboard →" link | W9b |
| D3 ✓r1 | NFR a11y / design 06: EvalCaseModal — focus not moved into / trapped in dialog (Tab reaches page behind); subtitle lacks owner name | W8 |
| D4 ✓r1 | design 01: draft/case modal opened from FindingCard renders beneath page content (PR header, tabs, cards overlap it — stacking context) | W9b |

## Findings
| ID | Round | Severity | Rule · location | Decision | Fixed in round |
|----|-------|----------|-----------------|----------|----------------|
| A1 | 1 | WARNING | onion/route-shape · server/src/modules/eval/http/routes.ts:139-145, :185-190 (compare/promote call several use cases, re-read runs) | fix (W4+W5 together: service return shape + route) | 1 |
| A2 | 1 | SUGGESTION | fe/premature-promotion · agent + skill EvalsTab/CasesHeader.tsx duplicated | fix — user: "роби все що треба" (+ L1 edit-modal owner name) | 1 |

## Verification
Final (r2 re-verify): INCOMPLETE — 0 NOT MET; open: C17 (planner, by hand), browser row (user, needs ≥ 2 real-model runs).
r1 (plan-verifier): INCOMPLETE.
- S2.change PARTIAL — 0020 lacks the no-backfill header note → implementer (W1 fix).
- C17 PARTIAL — shared eval components take `labels` props instead of `useTranslations` (W6/W8 deviation, client INSIGHTS 2026-11-20) → implementation-planner (amend C17), by hand.
- AC-48 NOT VERIFIED (skip path) → checked by orchestrator: skipped, not failed.
- Browser row NOT VERIFIED — chart focus/tooltip, banner → Compare, RunsTable → Compare, Promote need ≥ 2 real runs (provider key) → user.
- Test gaps → test-writer (on hold): AC-74 skill promote over HTTP, skill eval-settings GET/PUT, POST /eval/run-all.

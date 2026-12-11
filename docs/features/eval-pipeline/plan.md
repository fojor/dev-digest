# Eval Pipeline — implementation plan

Status: in progress (S1–S17 done) · Execution: multi-agent (W1–W9, chosen by the user 2026-12-09) · Spec: docs/features/eval-pipeline/spec.md (Spec ID eval-pipeline, approved 2026-12-09 incl. D10/D11; untracked in git — no commit yet, so no sha) · Size: L (new server module with background executor + 2 migrations + contract rewrite + 4 client surfaces: dashboard, per-owner dashboard, agent/skill Evals tabs, FindingCard action) · Packages: server, client (reviewer-core consumed unchanged) · Branch: lab-06-homework (stay on it) · Base commit: e2c5e96 · Date: 2026-12-09

> Why `ready` (2026-12-09): the spec is `Status: approved` (spec.md:4-5, "Так, затверджую"), after
> spec-creator applied this plan's two spec changes as D10 (AC-74 note "Restored from v<N>") and D11
> (owner delete removes its cases and runs, including an active run, which stops quietly; AC-81, AC-21,
> A6). The user chose multi-agent execution (Q1) and kept P1. Every AC is plannable and covered.

## 1. Plannability check

| ID | Requirement (short quote) | Verdict | Evidence / note |
|----|---------------------------|---------|-----------------|
| AC-1 | "Turn into eval case" on accepted/dismissed finding of an agent review | plannable | FindingCard has no agent id today (`FindingCard.tsx:27-43`); parents pass `agentId` from `ReviewRecord.agent_id` |
| AC-2 | disabled with tooltip when not decided / no agent | plannable | |
| AC-3 | modal pre-filled, nothing persisted until Save | plannable | `GET /findings/:id/eval-case-draft` is read-only |
| AC-4 | freeze diff of the finding's file + evidence files | plannable | `findings` table has no evidence column and `findingRowToDto` returns `evidence: null` (`reviews/application/helpers.ts:51`) → in practice only the finding's file is captured; see §3 |
| AC-5…AC-8 | save confirmed/draft, confirm, 409 on duplicate | plannable | partial unique index on `source_finding_id` |
| AC-9, AC-10 | Evals tab list, case modal with Diff/Files/PR meta tabs | plannable | |
| AC-11, AC-12 | validation both sides, contradictory overlap | plannable | server reuses reviewer-core `groundFindings` for the hunk check |
| AC-13, AC-14 | snapshot immutable; delete keeps past results | plannable | strict update schema; results rows keep a frozen copy, `case_id` FK `set null` |
| AC-15…AC-24 | async runs, freezing, engine parity, 409s, state machine, errored cases, reaper, run-all | plannable | reaper next to `reviewService.reapStaleRuns` in `app.ts:81-86` |
| AC-25…AC-33 | mechanical scoring | plannable | pure domain functions |
| AC-34…AC-40 | results, history, compare | plannable | |
| AC-41…AC-44 | sidebar entry, dashboard, polling, agent runs view | plannable | NAV is vendored (`client/src/vendor/ui/nav.ts`), client INSIGHTS 2026-11-26 |
| AC-45 | `verify:l06` script | plannable | server CLAUDE.md Gotchas says `package.json` is `skip-worktree`, but `git ls-files -v server/package.json` prints `H` (flag not set) on this checkout → R2 |
| AC-46…AC-48 | contract parity, sensitivity, Docker-gated integration | plannable | `test/helpers/pg.ts dockerAvailable()` self-skips |
| AC-49 | ≥ 8 confirmed cases delivered | plannable | A7 lets the plan decide → seed fixture (P1) |
| AC-50…AC-59 | single-case runs, Run on save | plannable | |
| AC-60…AC-62 | regression banner | plannable | |
| AC-63…AC-68 | trend chart, sparklines | plannable | |
| AC-69…AC-73 | Promote vN | plannable | `agent_versions` has no note column (`db/schema/agents.ts:41-52`) → expand migration adds `note` |
| AC-74 | Promote sN via existing restore, its existing note "Restored from v<N>" (D10) | plannable | existing restore writes `Restored from v${version}` (`skills/application/skills.service.ts:131`), which is what AC-74 now requires; plan reuses `restoreVersion` unchanged (S7, S10) |
| AC-75…AC-80 | skill-owned evals, host agent | plannable | |
| AC-81 | skill deleted → delete its cases and runs incl. an active run, which stops without writing further results (D11) | plannable | `SkillsRepository.delete` and `AgentsRepository.delete` are hard deletes (`skills.repository.ts:72`, `agents.repository.ts:90`), so FK `ON DELETE CASCADE` on `skill_id` / `agent_id` removes the rows; the executor's every write is an `UPDATE … WHERE id` that reports 0 rows → stops quietly (C14). The same path covers A6 / "Agent deleted" and the AC-21 sentence "does not become `failed`" |
| AC-82 | hermetic tests for the additions | plannable | |
| NFR No model in tests | zero network, no keys | plannable | MockLLMProvider / fake providers only |
| NFR Scoring performance | 100 cases × 50 findings < 100 ms | plannable | unit test with generous margin |
| NFR API latency | list p95 < 300 ms; start < 500 ms | plannable | indexes in S2; heavy frozen inputs never selected by list queries |
| NFR Per-case timeout | 120 s, progress n/total | plannable | |
| NFR Size cap | diff ≤ 200 KB, ≤ 20 expectations | plannable | |
| NFR Security | workspace scoping, 422, plain text, no diffs in logs | plannable | |
| NFR Cost guard | confirmation shows the case count | plannable | |
| NFR Accessibility | focus trap, Escape, keyboard chart points, icon+text status | plannable | keyboard via `fireEvent.focus/keyDown`; no `user-event` needed (client INSIGHTS 2026-12-04) |
| UT (4 items) | untrusted diff/PR text only through the engine; labels never fed to prompts | plannable | |

Spec changes needed (→ spec-creator): none. The three earlier items are resolved — spec approved
2026-12-09; AC-74 reworded as D10; AC-81 / AC-21 / A6 / "Agent deleted" reworded as D11.

## 2. Recommendations
| ID | Recommendation | ACs | Why | Impact / cost | Decision |
|----|----------------|-----|-----|---------------|----------|
| P1 | Deliver the homework dataset as an idempotent seed fixture (`server/src/db/seed-eval.ts`, ≥ 8 synthetic cases on the first seeded agent) instead of clicking cases together through the UI | AC-49 | seeded PRs have no patch text (root INSIGHTS 2026-11-30), so UI capture on the seed fails with "Cannot capture diff"; a fixture is reproducible and demo-ready | +1 file, +1 pure test; the UI path still works on real PRs (fojor/crm #2) | adopted in S11 (user raised no objection, 2026-12-09) |
| P2 | Hand-rolled SVG trend chart and sparkline (pure geometry helpers) instead of recharts | AC-63–AC-68, NFR a11y | needs gaps, broken segments, a "Case set changed" marker and keyboard-focusable points; recharts' ResponsiveContainer renders 0×0 in jsdom and its dots are not focusable | small helper + component, fully testable in jsdom | adopted in S13 |
| P3 | Keep the existing table names `eval_cases` / `eval_runs` (empty, legacy shape) and reshape them with an expand → contract migration pair, reusing compatible columns (`owner_kind`, `owner_id`, `name`, `notes`, `recall`, `precision`, `duration_ms`, `cost_usd`, `ran_at`) | AC-16, AC-33 | avoids drizzle-kit's interactive rename prompt (server INSIGHTS 2026-11-26) and keeps the "tables for all milestones up front" layout | two migrations instead of one | adopted in S2 |
| P4 | Replace (not extend) the legacy eval contracts with a new zod-only `contracts/eval.ts` | AC-46, AC-11 | the legacy shapes have no consumers outside `contracts.test.ts`; a zod-only file lets the client import `EvalExpectations` at runtime for live validation (client INSIGHTS 2026-11-25) | `contracts.test.ts` fixture rewritten | adopted in S1 |

## 3. Decisions (how)
| Topic | Decision |
|-------|----------|
| Module | New onion module `server/src/modules/eval/` (domain / application / infrastructure / http + `index.ts`). Its services are built in `platform/container.ts` (`container.evalService` …) because the boot reaper in `app.ts` needs them before modules register (same as `reviewService`). |
| Reads from other modules | Through narrow ports declared in `modules/eval/domain/ports.ts`, wired in the container: `FindingSourceReader` → new `ReviewService.findingSource()`; `AgentConfigReader` → `agentsRepo` + `skillsRepo.listEnabledForAgent`; `SkillReader` → `skillsRepo`; `AgentPromoter` → new `AgentsService.promote()`; `SkillRestorer` → `SkillsService.restoreVersion()`. To expose the last two, the container gains `agentsService` / `skillsService` getters and `agents/index.ts`, `skills/index.ts` use them. No cross-module imports. |
| Background execution | In-process fire-and-forget like review runs: `void executor.execute(runId).catch(log)` (server CLAUDE.md Gotchas; server INSIGHTS 2026-11-20 JobRunner `.catch`). No JobRunner: p-queue concurrency would serialise runs, and D7/D9 want full and single-case runs in parallel. Cases inside one run execute sequentially (predictable cost, simple progress). |
| Queued → running | The run row is inserted `queued` in the start request; the executor flips it to `running` on its first tick. |
| Per-case timeout | `Promise.race` against a 120 s timer (`timeoutMs` injectable for tests); the losing engine promise gets a `.catch(() => {})` so a late rejection never becomes an unhandledRejection. Reason `timeout`. |
| Run failed vs completed | `failed` when: LLM provider cannot be resolved (missing key), the frozen config is unreadable, every case errored, or the reaper finds it `queued`/`running` at boot (`error = 'interrupted'`). Otherwise `completed`. Owner deletion is never a reason for `failed` — the run is deleted (D11). |
| Owner deleted (D11: AC-81, AC-21, A6) | `eval_cases` / `eval_runs` carry nullable FK columns `agent_id` / `skill_id` with `ON DELETE CASCADE` (plus a CHECK tying them to `owner_kind` / `owner_id`); `eval_run_results.run_id` cascades from `eval_runs`. Agents and skills are hard-deleted by their existing repositories, so deleting either owner removes its cases, runs (any status, incl. `queued` / `running`) and result rows in the same statement — no change to the agents or skills delete code, and nothing ever marks such a run `failed`. Skill runs have only `skill_id` → deleting the host agent does not touch them (they keep their frozen config; a later start hits AC-78). |
| Executor when its run row is gone | Every executor write is an `UPDATE … WHERE id = $runId` (results: `… WHERE run_id AND id`) that returns whether a row changed: `markRunning`, `saveCaseResult`, `complete`, `fail` all return `boolean`. `false` at any point → the executor returns at once: no further engine calls, no further writes, no throw, no `logError` (an `info` log `eval.run.gone` with the run id only). No write path ever inserts or upserts a run or result row after `createFrozenRun`, so a deleted run cannot reappear and no `failed` row survives (C14). Same code path for agent and skill owners. |
| Frozen dataset storage | Freeze = one transaction in the repository: insert `eval_runs` (config snapshot jsonb, dataset version, case count, metrics null) + one `eval_run_results` row per frozen case with `status='pending'`, `frozen_input` jsonb, `frozen_expectations` jsonb, `case_fingerprint`. List queries never select `frozen_input`. |
| Concurrency gates | Service pre-check plus DB guarantee: partial unique index `eval_runs(owner_id) WHERE scope='full' AND status IN ('queued','running')` and `eval_runs(case_id) WHERE scope='single_case' AND status IN ('queued','running')`. The repository maps a unique violation to `{ conflict: activeRunId }`; the service throws `EvalRunActive(runId)` → 409 with `details.active_run_id`. |
| Dataset version | `ds-` + first 6 hex of sha256 over the canonical JSON of `[ { id, input, expectations } ]` sorted by case id (labels included — they are part of the expectation content). Hash function injected (`hash: (text) => string`), canonical string built by a pure domain function. Single-case runs get the version of their one-case dataset. |
| Config fingerprint (agent) | sha256 over canonical `{ provider, model, system_prompt, strategy, skills: [{ id, version }] in prompt order }`. `config_version = agent.version`. `vN*` is decided per pair of runs by the client from `(agent_version, fingerprint)` (helper `configVersionLabel`). |
| Skill config fingerprint | sha256 over `{ skill_id, skill_version, skill_body, host_agent_id, host_agent_fingerprint }`; display `sN` / `sN*`. |
| Engine call | Engine port `EvalEngine.review(input)` adapted in the container to `reviewPullRequest` from `@devdigest/reviewer-core`. Input: parsed frozen diff, frozen system prompt / model / strategy, frozen skill blocks rendered with reviewer-core `renderSkillBlock`, `prDescription` = frozen PR body, `task` = an eval task line built from the frozen PR number + title. **Never** `memory`, `projectDocs`, `callers`, `repoMap`, `intent` (AC-18, D3). `sessionId` = `eval:<runId>:<caseId>`. |
| Kept/dropped split | Scoring consumes `outcome.review.findings` (grounded; scope filter is off because no intent is passed) and `outcome.dropped`. |
| Expectation validation | Structural rules in domain (`start ≤ end` after Zod, ≤ 20, contradictory overlap AC-12, file normalisation). Hunk rule (AC-11): application builds synthetic `Finding`s and runs reviewer-core `groundFindings` against the frozen diff, so "intersects a hunk" means exactly what the grounding gate means. Client mirrors it with a small hunk parser (S15) for live feedback; the server is authoritative. |
| File normalisation (AC-26) | `normalizePath(p)`: strip one leading `./`, `a/` or `b/`; exact, case-sensitive compare. Applied to both sides at match time; expectations are stored as typed. |
| Capture (AC-4) | `ReviewService.findingSource()` returns the PR's whole unified diff (existing `loadDiff`: git first, `pr_files` fallback). The eval capture keeps only file sections whose new-side path ∈ {finding.file} ∪ {evidence files} (evidence is always empty today — assumed, R6). Missing file / no hunks → draft with warning `diff_unavailable` and `input.files = []`; > 200 KB → warning `diff_too_large`. Create re-validates and returns 422. |
| Finding with both timestamps | The later of `accepted_at` / `dismissed_at` decides `must_find` vs `must_not_flag` (edge case). |
| Draft owner options (AC-76) | The draft carries `owner_options`: the review's agent (default) and, when `findings.skill_id` is set, that skill. |
| Default host agent (AC-77) | First agent by name (case-insensitive, then id) that has the skill linked, enabled on the link or not (assumed — the spec says "links the skill"). Stored choice lives in `skill_eval_settings.host_agent_id` (`ON DELETE SET NULL`). |
| Promote agent (AC-70–AC-73) | `AgentsService.promote(ws, agentId, target, note)` in one UoW: version = current + 1 (always, even when only skills differ), patch provider/model/system_prompt/strategy, replace the skill set with the run's skills that still exist (enabled, in run order), `appendVersion(…, note)`. Note text `Promoted from vN`. Name, description, ci_fail_on, repo_intel, output_schema, enabled untouched. |
| Version note | New nullable `agent_versions.note` column; domain `AgentVersion.note`; contract `AgentVersion.note: string \| null \| undefined` (`.nullish()`). The eval owner dashboard reads the current version's note to label `vM+1 · promoted from vN` (AC-73). |
| Promote skill (AC-74) | Calls the existing `SkillsService.restoreVersion(ws, skillId, run.config.skill_version)`; host agent untouched. |
| Promote preview (AC-70, AC-72) | `GET /eval-runs/:id/promote-preview` returns the frozen vs current config, `omitted_skills`, `skills_not_rolled_back`, `is_current`. |
| Single-case exclusion (AC-52) | All aggregates (cards, deltas, trend, sparklines, banner, dashboard cards, compare, promote) filter `scope = 'full' AND status = 'completed'`; history lists include both scopes. |
| Case `last_result` (AC-9, AC-53) | Latest `eval_run_results` row of that case whose run is `completed` (any scope), with `expected_count` = number of `must_find`, `got_count` = grounded findings, plus duration and cost. |
| First-run / empty states (failure ACs) | No previous comparable run → `deltas: null` and hint (AC-36); no runs → `latest: null`, chart empty state (AC-67); banner `regression: null` (AC-62). Failed run with no earlier record → the run row itself holds `error` (e.g. `interrupted`, `No API key for openrouter`), shown in the runs table. |
| Windows | `days` query param ∈ {7, 30, 90}, default 30, filters trend points and the per-owner runs table; per-owner history capped at 50, workspace recent runs at 20. |
| Polling (AC-43) | TanStack `refetchInterval`: 3 s while any listed run is `queued`/`running`, `false` otherwise. |
| Client placement | Shared eval UI used by ≥ 2 routes goes to `client/src/components/eval/<Name>/` (like `components/diff-viewer/<Name>/`). These are feature components and call `useTranslations` for their own namespace, as `diff-viewer` does; every consumer test wraps those namespaces (C17). Route-only pieces stay in `_components`. |
| i18n namespaces | One namespace per writing stream so no locale file has two owners: `eval.json` (rewritten — current keys are dead strings, client INSIGHTS 2026-12-04; W6), `evalRuns.json` (W7), `evalCases.json` (W8, includes the FindingCard action keys W9 uses), `evalDashboard.json` (W9), plus `agents.json` / `skills.json` tab labels (W9). Only `en` exists. |
| Run on save preference (AC-59) | `localStorage` key `devdigest.eval.runOnSave` read through a tiny hook in the case modal folder; default off. |
| Trials | Always `1`, stored as a column for later. |
| Executor progress | `eval_runs.cases_done` / `cases_total` → `progress { done, total }`. |
| Logging | Executor logs run id, case id, status, error code only — never diffs, PR bodies or model text (NFR Security). |

## 4. Design

```
client                                server (modules/eval)                               other modules / core
FindingCard ─ TurnIntoEvalAction ─► GET /findings/:id/eval-case-draft ─► EvalCasesService.draftFromFinding
                                       └─ FindingSourceReader (container) ─────────────► ReviewService.findingSource → loadDiff
EvalCaseModal ─ save ─────────────► POST/PATCH /eval-cases ─► EvalCasesService (validate: domain + groundFindings)
Evals tab / dashboard ─ Run ──────► POST /agents/:id/eval-runs (202) ─► EvalRunsService.startFull
                                       ├─ AgentConfigReader (agentsRepo + skillsRepo) → frozen config + fingerprint
                                       ├─ EvalRunsRepository.createFrozenRun (tx: run + pending result rows)
                                       └─ void RunExecutor.execute(runId).catch(log)
                                             loop case: EvalEngine.review(frozen) ──────► reviewer-core reviewPullRequest (+ grounding)
                                                        scoreCase (pure) → saveCaseResult
                                             aggregateRun (pure) → complete(status, metrics)
useOwnerEvalDashboard (polls) ────► GET /agents/:id/eval-dashboard?days= ─► EvalDashboardService (trend, regression, deltas, sparkline)
CompareModal ─────────────────────► GET /eval-runs/compare?base&head ─► comparison policies
PromoteDialog ────────────────────► POST /eval-runs/:id/promote ─► AgentPromoter → AgentsService.promote | SkillRestorer → SkillsService.restoreVersion
app.ts boot ──────────────────────► container.evalRunsService.reapInterrupted()  (before listen, after reviews reaper)
```

Why this shape: scoring, fingerprints, banner, trend and comparison are pure policies (cheap hermetic tests,
AC-25/AC-82); the only I/O seams are ports, so the sensitivity test (AC-47) drives the real executor and
the real reviewer-core engine with a deterministic fake LLM. Rejected: JobRunner (serialises runs, and
D7/D9 need parallel runs); a separate `eval_case_versions` table (results already keep a frozen copy);
a client-side recharts chart (P2).

### API and contracts
Designed here from the spec's ACs and Workflow diagrams. All bodies `snake_case`; errors `{ error: { code, message, details } }`; lists are plain arrays. New file `server/src/vendor/shared/contracts/eval.ts` (imports only `zod`).

| Interface | Kind | Shape (fields, errors) | Producer → consumer | Covers |
|-----------|------|------------------------|---------------------|--------|
| `EvalOwnerKind`, `EvalCaseStatus`, `EvalRunScope`, `EvalRunStatus`, `EvalCaseResultStatus`, `EvalFindingClass` | Zod enums | `agent\|skill`; `draft\|confirmed`; `full\|single_case`; `queued\|running\|completed\|failed`; `passed\|failed\|errored`; `tp\|duplicate\|fp_must_not_flag\|fp_unlabelled` | shared | AC-21, AC-28 |
| `EvalExpectation` / `EvalExpectations` | Zod | `{ kind, file (min 1), start_line ≥1, end_line ≥1, severity?, category?, title?, note? }` with refine `start_line ≤ end_line`; list `.min(1).max(20)` | shared (client imports at runtime from `@/vendor/shared/contracts/eval`) | AC-11, NFR size |
| `EvalCaseInput` | Zod | `{ diff: string (≤ 200 KB), files: string[], meta: { repo, pr_number, title, body?, base, head_sha, source_review_id?, source_finding_id? } }` | shared | AC-4, AC-10 |
| `EvalCase` | Zod | spec "EvalCase" + `last_result?: { run_id, status, expected_count, got_count, duration_ms, cost_usd\|null, cost_partial }` | server → client | AC-9, AC-53 |
| `EvalCaseDraft` | Zod | EvalCase minus id/timestamps/last_result + `warnings: ('diff_unavailable'\|'diff_too_large'\|'anchor_outside_diff')[]`, `owner_options: { kind, id, name }[]`, `source_finding_id` | server → client | AC-3, AC-76 |
| `EvalCaseCreate` (`.strict()`) | Zod | `{ name, status, input, expectations, notes?, source_finding_id?, owner_kind, owner_id }` | client → server | AC-5, AC-6 |
| `EvalCaseUpdate` (`.strict()`) | Zod | `{ name?, expectations?, notes?, status?: 'confirmed' }` — any other key (e.g. `input`) → 422 | client → server | AC-7, AC-13 |
| `EvalCaseLink` | Zod | `{ finding_id, case_id, owner_kind, owner_id }` | server → client | AC-8 |
| `EvalAgentConfig` / `EvalSkillConfig` / `EvalRunConfig` | Zod | spec "EvalRun.config" (union discriminated by `kind: 'agent'\|'skill'`) | server → client | AC-16, AC-79 |
| `EvalRunMetrics` | Zod | spec "metrics" | server → client | AC-29–AC-32 |
| `EvalRun` | Zod | spec "EvalRun" + `owner_name`, `case_name?` (single_case), `config_version` (int), `config_note?` | server → client | AC-34, AC-52 |
| `EvalScoredFinding` | Zod | `{ file, start_line, end_line, title, severity, category, rationale, classification }` (own shape — keeps the file zod-only) | server → client | AC-28 |
| `EvalRunCaseResult` | Zod | spec "EvalRunCaseResult" (findings = `EvalScoredFinding[]`, dropped = `{ finding: { file, start_line, end_line, title }, reason }[]`) | server → client | AC-33 |
| `EvalRunDetail` | Zod | `{ run: EvalRun, results: EvalRunCaseResult[] }` | server → client | AC-16, AC-33 |
| `EvalRunComparison` | Zod | spec "EvalRunComparison" | server → client | AC-37, AC-38, AC-40 |
| `EvalTrendPoint`, `EvalRegression` | Zod | spec shapes; `regressed/improved.metric ∈ recall\|precision\|grounding_pass_rate` | server → client | AC-60–AC-66 |
| `EvalOwnerDashboard` | Zod | `{ owner: { kind, id, name, model, host_agent? }, current_config: { version, fingerprint, note\|null }, confirmed_cases, latest: EvalRun\|null, deltas: Record<metric, number\|null>\|null, sparkline: { run_id, recall, precision, grounding_pass_rate }[], trend: EvalTrendPoint[], regression: EvalRegression\|null, runs: EvalRun[] }` | server → client | AC-36, AC-60, AC-63, AC-68, AC-73 |
| `EvalWorkspaceDashboard` | Zod | `{ agents: EvalOwnerCard[], skills: EvalOwnerCard[], recent_runs: EvalRun[] }`; card = `{ owner_kind, owner_id, name, model, last_run: EvalRun\|null, last_completed: EvalRun\|null, sparkline }` | server → client | AC-42, AC-80 |
| `EvalRunAllResult` | Zod | `{ started: { agent_id, agent_name, run_id }[], skipped: { agent_id, agent_name, reason: 'disabled'\|'no_confirmed_cases'\|'active_run' }[] }` | server → client | AC-24 |
| `EvalPromotePreview`, `PromoteResult` | Zod | preview `{ run_id, is_current, frozen: EvalRunConfig, current: EvalRunConfig, omitted_skills, skills_not_rolled_back }`; result = spec "PromoteResult" | server → client | AC-69–AC-74 |
| `SkillEvalSettings` | Zod | spec shape | both | AC-77 |
| `AgentVersion.note` | Zod change in `knowledge.ts` | `note: z.string().nullish()` | server → client | AC-70, AC-73 |
| `GET /findings/:id/eval-case-draft` | route | → `EvalCaseDraft`; 404 `finding_not_found` (other workspace too); 409 `eval_finding_not_eligible` (not decided / no agent) | server → client | AC-3, AC-4, AC-76 |
| `GET /eval-cases/links?finding_ids=a,b` | route | → `EvalCaseLink[]` (≤ 500 ids) | server → client | AC-8 |
| `POST /eval-cases` | route | `EvalCaseCreate` → 201 `EvalCase`; 409 `eval_case_exists` `{ case_id }`; 422 `validation_error` / `eval_invalid_expectations` / `eval_contradictory_expectations` / `eval_diff_unavailable` / `eval_diff_too_large`; 404 owner | client → server | AC-5, AC-6, AC-8, AC-11, AC-12 |
| `GET /agents/:id/eval-cases`, `GET /skills/:id/eval-cases` | route | → `EvalCase[]` | server → client | AC-9, AC-75 |
| `GET /eval-cases/:id` · `PATCH /eval-cases/:id` · `DELETE /eval-cases/:id` (204) · `POST /eval-cases/:id/confirm` | routes | `EvalCaseUpdate`; 404 `eval_case_not_found` | both | AC-7, AC-10–AC-14 |
| `POST /eval-cases/:id/runs` | route | → 202 `EvalRun` (scope `single_case`); 409 `eval_run_active` `{ active_run_id }`; 409 `eval_no_host_agent` | client → server | AC-50, AC-55, AC-78 |
| `POST /agents/:id/eval-runs`, `POST /skills/:id/eval-runs` | route | → 202 `EvalRun`; 409 `eval_no_confirmed_cases` (no row created); 409 `eval_run_active` `{ active_run_id }`; 409 `eval_no_host_agent` | client → server | AC-15, AC-19, AC-20, AC-78 |
| `GET /agents/:id/eval-runs?days=`, `GET /skills/:id/eval-runs?days=` | route | → `EvalRun[]` newest first, ≤ 50 | server → client | AC-44, AC-52 |
| `GET /eval-runs/:id` | route | → `EvalRunDetail`; 404 `eval_run_not_found` | server → client | AC-16, AC-33 |
| `GET /eval-runs/compare?base=&head=` | route | → `EvalRunComparison`; 422 `eval_runs_not_comparable` (different owners, single-case, not completed) | server → client | AC-37–AC-40 |
| `GET /agents/:id/eval-dashboard?days=`, `GET /skills/:id/eval-dashboard?days=` | route | → `EvalOwnerDashboard` | server → client | AC-36, AC-60–AC-68, AC-73, AC-75 |
| `GET /eval/dashboard` | route | → `EvalWorkspaceDashboard` | server → client | AC-42, AC-80 |
| `POST /eval/run-all` | route | → 200 `EvalRunAllResult` (agents only) | client → server | AC-24, AC-80 |
| `GET /eval-runs/:id/promote-preview` · `POST /eval-runs/:id/promote` | routes | preview / `PromoteResult`; 409 `eval_promote_not_allowed` (not a completed full run, or equals current) | both | AC-69–AC-74 |
| `GET /skills/:id/eval-settings` · `PUT /skills/:id/eval-settings` | routes | `{ host_agent_id: string\|null }` → `SkillEvalSettings`; 404 agent from another workspace | both | AC-77 |

Error codes added to `DOMAIN_STATUS` (`server/src/platform/errors.ts`): `eval_case_not_found` 404, `eval_run_not_found` 404, `eval_case_exists` 409, `eval_finding_not_eligible` 409, `eval_no_confirmed_cases` 409, `eval_run_active` 409, `eval_no_host_agent` 409, `eval_promote_not_allowed` 409, `eval_invalid_expectations` 422, `eval_contradictory_expectations` 422, `eval_diff_unavailable` 422, `eval_diff_too_large` 422, `eval_runs_not_comparable` 422.

### Impact map
| Package | Ring / folder | File | New / Changed | Skills (implementer set) | Step | ACs | Stream |
|---------|---------------|------|---------------|--------------------------|------|-----|--------|
| server | vendor/shared | `server/src/vendor/shared/contracts/eval.ts` | New | zod, typescript-expert | S1 | AC-46 + all API ACs | W1 |
| server | vendor/shared | `server/src/vendor/shared/contracts/knowledge.ts` | Changed (drop legacy eval shapes; `AgentVersion.note`) | zod | S1 | AC-70, AC-73 | W1 |
| server | vendor/shared | `server/src/vendor/shared/contracts/eval-ci.ts` | Changed (drop legacy eval section) | zod | S1 | AC-46 | W1 |
| server | vendor/shared | `server/src/vendor/shared/index.ts` | Changed (export `eval.js`) | zod | S1 | AC-46 | W1 |
| client | vendor/shared | `client/src/vendor/shared/{contracts/eval.ts,contracts/knowledge.ts,contracts/eval-ci.ts,index.ts}` | New / Changed (byte copy) | zod | S1 | AC-46 | W1 |
| server | test | `server/test/contracts.test.ts` | Changed (new EvalRun fixture) | typescript-expert | S1 | AC-46 | W1 |
| server | db | `server/src/db/schema/eval.ts` | Changed | drizzle-orm-patterns, postgresql-table-design | S2 | AC-5, AC-14, AC-16, AC-20, AC-55, AC-77, AC-81 | W1 |
| server | db | `server/src/db/schema/agents.ts` | Changed (`agent_versions.note`) | drizzle-orm-patterns, postgresql-table-design | S2 | AC-70 | W1 |
| server | db | `server/src/db/migrations/0020_*.sql`, `0021_*.sql`, `meta/*` | New (generated) | postgresql-table-design | S2 | same | W1 |
| server | eval domain | `server/src/modules/eval/domain/{types,errors,ports,scoring,metrics,fingerprints,expectations,regression,trend,comparison,run-state}.ts` | New | onion-architecture, typescript-expert | S3 | AC-11, AC-12, AC-21, AC-25–AC-32, AC-35–AC-40, AC-60–AC-68 | W2 |
| server | test | `server/test/eval-{scoring,metrics,fingerprints,expectations,regression,trend,comparison,run-state}.test.ts` | New | typescript-expert | S3 | same | W2 |
| server | agents (domain/app/infra/http) | `server/src/modules/agents/domain/{types,policies,ports}.ts`, `application/agents.service.ts`, `infrastructure/{agents.repository,mappers}.ts`, `http/presenter.ts` | Changed | onion-architecture, drizzle-orm-patterns, typescript-expert | S4 | AC-70, AC-71, AC-73 | W3 |
| server | test | `server/test/eval-agents-promote.test.ts` | New | typescript-expert | S4 | AC-70, AC-71 | W3 |
| server | reviews application | `server/src/modules/reviews/application/service.ts`, `domain/types.ts` | Changed (`findingSource`) | onion-architecture | S5 | AC-3, AC-4, AC-76 | W3 |
| server | test | `server/test/eval-finding-source.test.ts` | New | typescript-expert | S5 | AC-4 | W3 |
| server | eval application | `server/src/modules/eval/application/{eval-cases.service,capture}.ts` | New | onion-architecture, typescript-expert | S6 | AC-3–AC-14, AC-76 | W4 |
| server | eval application | `server/src/modules/eval/application/{eval-runs.service,run-executor,eval-dashboard.service,eval-promote.service}.ts` | New | onion-architecture, typescript-expert | S7 | AC-15–AC-24, AC-33–AC-44, AC-50–AC-55, AC-60–AC-81 | W4 |
| server | test | `server/test/eval-{cases-service,runs-service,run-executor,sensitivity,dashboard-service,promote}.test.ts` | New | typescript-expert | S6, S7 | see AC coverage | W4 |
| server | eval infrastructure | `server/src/modules/eval/infrastructure/{eval-cases.repository,eval-runs.repository,skill-eval-settings.repository,mappers}.ts` | New | onion-architecture, drizzle-orm-patterns, zod | S8 | AC-5–AC-9, AC-14, AC-16, AC-20, AC-23, AC-33, AC-55, AC-77 | W5 |
| server | test | `server/test/eval-repository.it.test.ts` | New | drizzle-orm-patterns | S8 | AC-20, AC-55, AC-14, AC-81 | W5 |
| server | eval http + factory | `server/src/modules/eval/http/{routes,schemas,presenter}.ts`, `server/src/modules/eval/index.ts`, `server/src/modules/index.ts`, `server/src/platform/errors.ts` | New / Changed | onion-architecture, fastify-best-practices, zod | S9 | all API ACs, NFR Security | W5 |
| server | composition root | `server/src/platform/container.ts`, `server/src/app.ts`, `server/src/modules/agents/index.ts`, `server/src/modules/skills/index.ts` | Changed | onion-architecture, fastify-best-practices | S10 | AC-23, AC-70, AC-74 + wiring | W5 |
| server | harness | `server/package.json` (script), `server/test/eval-contracts-parity.test.ts`, `server/test/eval-routes.it.test.ts`, `server/src/db/seed-eval.ts`, `server/test/eval-seed-dataset.test.ts` | Changed / New | drizzle-orm-patterns, typescript-expert | S11 | AC-45–AC-49, AC-82 | W5 |
| client | lib | `client/src/lib/hooks/eval.ts`, `client/src/lib/hooks/eval.test.tsx`, `client/src/lib/eval-format.ts`, `client/src/lib/eval-format.test.ts` | New | frontend-ui-architecture, react-best-practices, typescript-expert, react-testing-library | S12 | AC-43, AC-29–AC-31 display, AC-35, Definitions `vN*` | W6 |
| client | components/eval | `client/src/components/eval/{MetricCards,Sparkline,RegressionBanner,TrendChart}/**`, `client/messages/en/eval.json` | New / Changed (rewrite) | frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert | S13 | AC-36, AC-60–AC-68 | W6 |
| client | components/eval | `client/src/components/eval/{RunsTable,CompareModal,PromoteDialog,OwnerEvalOverview}/**`, `client/messages/en/evalRuns.json` | New | frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert | S14 | AC-34, AC-37–AC-40, AC-44, AC-52, AC-69–AC-74 | W7 |
| client | components/eval | `client/src/components/eval/{EvalCaseModal,CaseList}/**`, `client/messages/en/evalCases.json` | New | frontend-ui-architecture, react-best-practices, react-testing-library, zod, typescript-expert | S15 | AC-3, AC-9–AC-14, AC-50, AC-51, AC-53, AC-56–AC-59, AC-76 | W8 |
| client | app/eval + vendor nav | `client/src/app/eval/page.tsx`, `client/src/app/eval/_components/EvalDashboardView/**`, `client/src/app/eval/agents/[id]/page.tsx`, `client/src/app/eval/skills/[id]/page.tsx`, `client/src/app/eval/_components/OwnerDashboardView/**`, `client/src/vendor/ui/nav.ts`, `client/messages/en/evalDashboard.json` | New / Changed | frontend-ui-architecture, next-best-practices, react-best-practices, react-testing-library | S16 | AC-24, AC-41–AC-44, AC-80 | W9 |
| client | app/agents, app/skills, app/repos PR route | `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts,AgentEditor.test.tsx}`, `.../AgentEditor/_components/EvalsTab/**`, `client/src/app/skills/_components/SkillPanel/{SkillPanel.tsx,constants.ts}`, `.../SkillPanel/_components/EvalsTab/**`, `client/src/app/repos/[repoId]/pulls/[number]/_components/{TurnIntoEvalAction/**,FindingCard/FindingCard.tsx,FindingCard/FindingCard.test.tsx,FindingsPanel/FindingsPanel.tsx,DiffTab/DiffTab.tsx}`, `client/messages/en/{agents,skills}.json` | New / Changed | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library | S17 | AC-1, AC-2, AC-8, AC-9, AC-15, AC-75, AC-77 | W9 |

### Constraints
- **C1** Zod contracts: change `server/src/vendor/shared` first, then copy byte-identically to `client/src/vendor/shared`; `scripts/check-contracts.sh` must pass — source: root CLAUDE.md "Cross-package conventions".
- **C2** `contracts/eval.ts` imports nothing but `zod`, because the client imports `EvalExpectations` from it as a value; a runtime import of the `@devdigest/shared` barrel 500s the Next dev build — source: client INSIGHTS 2026-11-20 and 2026-11-25, root INSIGHTS 2026-12-04 (`check-contract-runtime-imports.mjs`). All other client imports from `@devdigest/shared` are `import type`.
- **C3** Onion rings and import table; no cross-module imports; `new` only in `platform/container.ts` / module `index.ts`; services take narrow deps, never `Container`; architecture test baseline stays empty — source: skill `onion-architecture`, server CLAUDE.md Conventions.
- **C4** Domain errors carry `code` only; every new code is added to `DOMAIN_STATUS` (unmapped → 400) — source: server INSIGHTS 2026-11-26 (API contract).
- **C5** reviewer-core is consumed unchanged; the grounding gate and `INJECTION_GUARD` are never bypassed or duplicated; `platform/grounding.ts` / `platform/prompt.ts` untouched — source: reviewer-core CLAUDE.md "Do not touch", server CLAUDE.md "Do not touch", spec failure contract.
- **C6** Every promise not awaited in long-lived server code gets a `.catch` that records the failure (executor, losing timeout race) — source: server INSIGHTS 2026-11-20 (JobRunner).
- **C7** `drizzle-kit generate` cannot answer prompts: a table edit that both adds and drops columns is split into an expand generation (adds only) and a contract generation (drops only) — source: server INSIGHTS 2026-11-26; root CLAUDE.md cross-cutting rule.
- **C8** Test migrations on a throwaway `pgvector/pgvector:pg16` container, never on `devdigest_pgdata`; never `docker compose down -v` — source: server INSIGHTS 2026-11-26, root CLAUDE.md "Do not touch".
- **C9** A DB-backed test imports `test/helpers/pg.ts` and ends in `.it.test.ts`; it self-skips without Docker; under OrbStack set `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock` — source: server CLAUDE.md Conventions, TESTING.md, server INSIGHTS 2026-11-25.
- **C10** Hermetic tests: no network, no keys; key-less paths are built without the LLM override and with `MockSecretsProvider` — source: server CLAUDE.md, server INSIGHTS 2026-12-05.
- **C11** Fake credentials / secret-shaped fixture text (e.g. a "stripe-key-leak" case) are built at runtime (`'sk_' + 'live_' + 'x'.repeat(24)`), never as literals — source: root INSIGHTS 2026-11-24 (pr-self-review secret rule), server INSIGHTS 2026-12-06.
- **C12** Concurrency tests wait on an "entered" promise from the fake provider, never a fixed `setTimeout` — source: server INSIGHTS 2026-11-26 (flaky concurrency test).
- **C13** `server/package.json` is `skip-worktree`; edit only the `scripts` entry and do not rely on `test:unit`/`test:integration` — source: server CLAUDE.md Gotchas, TESTING.md.
- **C14** A run whose owner (agent or skill) was deleted stops as soon as any executor write (`markRunning`, `saveCaseResult`, `complete`, `fail`) reports 0 rows changed: no further engine call or write, no throw, no insert/upsert that could recreate the run, never a `failed` status for it — source: spec D11 (AC-81, AC-21, A6), §3 "Executor when its run row is gone".
- **C15** Case diffs, PR bodies and model text are never logged; logs carry ids, statuses and error codes only — source: spec NFR Security; container `logBriefError` pattern.
- **C16** Client: data only via `lib/hooks/eval.ts` (`queryOptions` factories, keys general → specific: `["eval", …]`); no fetch in components; no query data copied into `useState`; branching rules in `helpers.ts` with tests; no `export *` in new code (import `@/lib/hooks/eval` directly, do not add it to the legacy `lib/hooks/index.ts` barrel) — source: skill `frontend-ui-architecture`.
- **C17** Shared eval components call `useTranslations` for their own namespace (like `components/diff-viewer`); every test that renders them wraps `eval`, `evalRuns`, `evalCases` as needed in `NextIntlClientProvider` — source: client INSIGHTS 2026-11-20 (i18n in shared components).
- **C18** No hardcoded UI strings; diff / PR text rendered as plain text (`<pre>` / text nodes, never `Markdown` or `dangerouslySetInnerHTML`) — source: client CLAUDE.md, spec NFR Security / Untrusted inputs.
- **C19** Sidebar entry = vendored change to `client/src/vendor/ui/nav.ts` (noted as vendored in the PR); `app-shell/helpers.ts` already maps `/eval` → `eval` — source: client INSIGHTS 2026-11-26, client CLAUDE.md "Do not touch".
- **C20** Status pills use icon + text, never colour alone; when one border side differs write all four longhands — source: spec NFR Accessibility, client INSIGHTS 2026-11-20 (style shorthands).
- **C21** Fake-timer polling tests set `notifyManager.setScheduler(queueMicrotask)` and restore it; `beforeEach` bodies use braces — source: client INSIGHTS 2026-11-25, 2026-11-26.
- **C22** ESLint: `npx eslint .` per package; no stale `eslint-disable` — source: root INSIGHTS 2026-11-24.
- **C23** Agents and skills are workspace-global, not repo-scoped; eval data keyed by owner id + workspace, never by repo — source: root INSIGHTS 2026-12-04 (per-repo data on agents/skills).
- **C24** Package managers: server `pnpm` (global), client `npx -y pnpm@10` — source: root CLAUDE.md, client INSIGHTS 2026-11-20, server INSIGHTS 2026-11-24.

## 5. Implementation plan
Each step compiles and is testable on its own; order matters only where "depends on" says so. All server
test files of this feature are named `server/test/eval-*.test.ts` / `eval-*.it.test.ts` so `verify:l06`
selects them by prefix.

### S1. Eval contracts (replace legacy shapes) — package: server (+ byte copy to client vendor) · depends on: — · stream: W1
- **Covers:** AC-46 (+ enables every API AC: AC-3, AC-5–AC-16, AC-33–AC-44, AC-50, AC-60–AC-80), AC-70, AC-73
- **Files:** `server/src/vendor/shared/contracts/eval.ts` (new), `server/src/vendor/shared/contracts/knowledge.ts` (changed), `server/src/vendor/shared/contracts/eval-ci.ts` (changed), `server/src/vendor/shared/index.ts` (changed), the same four under `client/src/vendor/shared/` (copy), `server/test/contracts.test.ts` (changed)
- **Change:**
  - New `contracts/eval.ts` with every shape in §4 "API and contracts" (`EvalOwnerKind` moves here). Import only `zod`.
  - `knowledge.ts`: delete `EvalPerTrace`, `EvalRun`, `EvalOwnerKind`, `EvalCase`; add `note: z.string().nullish()` to `AgentVersion`.
  - `eval-ci.ts`: delete the "Eval — case input + persisted run record + dashboard" section (`EvalCaseInput`, `EvalRunRecord`, `EvalRunResult`, `EvalTrendPoint`, `EvalDashboard`) and the now-unused imports (`EvalRun`, `EvalOwnerKind`). Leave `productionize.ts` `PluginEvalCase` alone (out of scope).
  - `index.ts`: `export * from './contracts/eval.js';` and update the header comment.
  - `cp -R server/src/vendor/shared/. client/src/vendor/shared/`.
  - `contracts.test.ts`: replace the legacy `EvalRun.parse` fixture with a new-shape `EvalRun` fixture and an `EvalExpectations` refine case (`start_line > end_line` fails).
- **Skills to apply:** zod, typescript-expert
- **Rules that must hold:** C1, C2
- **Tests:** `server/test/contracts.test.ts` › "AI contracts parse fixtures" (new EvalRun fixture; expectation refine rejects reversed range).
- **Done when:** `cd server && pnpm exec vitest run test/contracts.test.ts` passes · `diff -r server/src/vendor/shared client/src/vendor/shared` prints nothing · `grep -n "import" server/src/vendor/shared/contracts/eval.ts` shows only `zod`.

### S2. Eval tables: expand + contract migrations — package: server · depends on: — · stream: W1
- **Covers:** AC-5, AC-6, AC-8, AC-14, AC-16, AC-20, AC-23, AC-33, AC-55, AC-70, AC-77, AC-81 (+ NFR API latency)
- **Files:** `server/src/db/schema/eval.ts` (changed), `server/src/db/schema/agents.ts` (changed), `server/src/db/migrations/0020_<generated>.sql` + `0021_<generated>.sql` + `meta/_journal.json` + `meta/0020_snapshot.json` + `meta/0021_snapshot.json` (generated)
- **Change:**
  - **Expand generation** (adds only; `pnpm db:generate`):
    - `eval_cases` + `status text enum(draft,confirmed) not null default 'draft'`, `source_finding_id uuid → findings.id ON DELETE SET NULL`, `agent_id uuid → agents.id ON DELETE CASCADE`, `skill_id uuid → skills.id ON DELETE CASCADE`, `input jsonb not null`, `expectations jsonb not null`, `created_at`, `updated_at`; unique partial index on `source_finding_id WHERE source_finding_id IS NOT NULL`; index `(workspace_id, owner_kind, owner_id)`; CHECK `(owner_kind='agent' AND agent_id=owner_id AND skill_id IS NULL) OR (owner_kind='skill' AND skill_id=owner_id AND agent_id IS NULL)`.
    - `eval_runs` + `workspace_id → workspaces ON DELETE CASCADE`, `owner_kind`, `owner_id`, `agent_id` (FK cascade), `skill_id` (FK cascade), `scope`, `status`, `error`, `finished_at`, `cases_done`, `cases_total`, `dataset_version`, `case_count`, `config_snapshot jsonb`, `config_fingerprint`, `config_version int`, `grounding_pass_rate`, `invalid_citations`, `cases_passed`, `cases_errored`, `tp`, `fp_must_not_flag`, `fp_unlabelled`, `duplicates`, `cost_partial bool default false`, `trials int default 1`; alter `case_id` to nullable with FK `ON DELETE SET NULL`; reuse `ran_at` (= started_at), `recall`, `precision`, `duration_ms`, `cost_usd`; partial unique indexes from §3 "Concurrency gates"; indexes `(workspace_id, ran_at)`, `(owner_id, ran_at)`; same owner CHECK as above but for skill runs `agent_id IS NULL`.
    - New `eval_run_results` (`id`, `run_id → eval_runs ON DELETE CASCADE`, `case_id uuid` no FK, `case_name`, `position int`, `status text` incl. `pending`, `error`, `frozen_input jsonb`, `frozen_expectations jsonb`, `case_fingerprint`, `findings jsonb`, `dropped jsonb`, `expectation_matches jsonb`, `duration_ms`, `tokens_in`, `tokens_out`, `cost_usd`); indexes `(run_id, position)`, `(case_id)`.
    - New `skill_eval_settings` (`skill_id pk → skills ON DELETE CASCADE`, `host_agent_id → agents ON DELETE SET NULL`).
    - `agent_versions` + `note text` (nullable).
  - **Contract generation** (drops only; second `pnpm db:generate`): drop `eval_cases.input_diff`, `input_files`, `input_meta`, `expected_output`; drop `eval_runs.actual_output`, `pass`, `citation_accuracy`.
  - Tables are empty by design (server CLAUDE.md Map) → NOT NULL adds need no backfill; note it in the migration header comment.
- **Skills to apply:** drizzle-orm-patterns, postgresql-table-design (partial unique index, CHECK, FK actions)
- **Rules that must hold:** C7, C8
- **Tests:** applied on a throwaway `pgvector/pgvector:pg16` (CREATE EXTENSION vector, then 0000…0021 with `psql -v ON_ERROR_STOP=1`); the repository integration test in S8 exercises the indexes.
- **Done when:** both generations ran without a prompt · `cd server && npx eslint src/db/schema` passes (package-wide typecheck runs at the join point) · throwaway-Postgres apply of 0000–0021 succeeds.

### S3. Eval domain: types, ports and pure policies — package: server · depends on: — · stream: W2
- **Covers:** AC-11, AC-12, AC-21, AC-81 (boolean write ports), AC-25, AC-26, AC-27, AC-28, AC-29, AC-30, AC-31, AC-32, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-60, AC-61, AC-62, AC-63, AC-65, AC-66, AC-68, AC-73 (+ NFR Scoring performance, Definitions)
- **Files:** `server/src/modules/eval/domain/types.ts`, `errors.ts`, `ports.ts`, `scoring.ts`, `metrics.ts`, `fingerprints.ts`, `expectations.ts`, `regression.ts`, `trend.ts`, `comparison.ts`, `run-state.ts` (all new); tests `server/test/eval-scoring.test.ts`, `eval-metrics.test.ts`, `eval-fingerprints.test.ts`, `eval-expectations.test.ts`, `eval-regression.test.ts`, `eval-trend.test.ts`, `eval-comparison.test.ts`, `eval-run-state.test.ts` (new)
- **Change:**
  - `types.ts`: camelCase domain types: `EvalCase`, `EvalCaseInputSnapshot`, `Expectation`, `EvalRun` (scope, status, progress, config snapshot union `AgentRunConfig | SkillRunConfig`, metrics), `FrozenCase`, `CaseResult`, `ScoredFinding`, `TrendPoint`, `Regression`, `Comparison`, `OwnerRef { kind, id }`.
  - `errors.ts`: `DomainError` subclasses with the codes in §4 (`EvalRunActive(activeRunId)` puts it in `details.active_run_id`; `EvalCaseExists(caseId)` likewise).
  - `ports.ts`: `EvalCasesRepository`, `EvalRunsRepository` (incl. `createFrozenRun(run, cases) → { run } | { conflict: string }`; executor writes `markRunning(runId)`, `saveCaseResult(runId, result)`, `complete(runId, status, metrics)`, `fail(runId, error)` each `→ Promise<boolean>` = "a row changed" (C14); `reapInterrupted() → number`), `SkillEvalSettingsRepository`, `FindingSourceReader`, `AgentConfigReader`, `SkillReader`, `AgentPromoter`, `SkillRestorer`, `EvalEngine` (own input/output types: `{ systemPrompt, model, strategy, skills: string[], diff: UnifiedDiff, prDescription?, task, llm, sessionId }` → `{ findings, dropped, tokensIn, tokensOut, costUsd }`), `LlmResolver`, `DiffParser`, `Hasher`, `Clock`.
  - `scoring.ts`: `normalizePath`, `rangesOverlap` (closed, reversed normalised), `overlapLength`, `matchCase(expectations, grounded)` → one-to-one assignment ordered by largest overlap, then smallest start-line distance, then finding index (AC-27); `classifyFindings` → `tp | duplicate | fp_must_not_flag | fp_unlabelled` (AC-28: duplicate = overlaps a `must_find` already matched by another finding; `fp_must_not_flag` checked before `fp_unlabelled`); `caseStatus` (AC-32).
  - `metrics.ts`: `aggregateRun(results)` → recall / precision / grounding pass rate / invalid citations / pass, errored, tp, fp, duplicate counts; `null` when a denominator is 0 (AC-29–AC-31); errored cases add their `must_find` to the recall denominator only (AC-22, A4); `sumCost` → `{ costUsd, partial }` lower bound when any case cost is unknown (AC-35).
  - `fingerprints.ts`: `canonicalJson`, `datasetCanonical(cases)`, `agentConfigCanonical(cfg)`, `skillConfigCanonical(cfg)`, `datasetVersionLabel(hash, count)`; pure (hash injected by the caller).
  - `expectations.ts`: `findContradictions` (AC-12: a `must_find` and a `must_not_flag` overlapping on the same file), `filesMissingFromDiff(expectations, files)`, max 20.
  - `regression.ts`: `detectRegression(latest, previousComparable, caseStatuses)` → `Regression | null`; threshold 2 percentage points (AC-60, A9); improved metrics ≥ 2 pts (AC-61); `null` metric never triggers (AC-62).
  - `trend.ts`: `trendPoints(completedFullRuns, windowStart)` oldest → newest with `dataset_changed_from_previous` (AC-63, AC-65); `sparklineRuns(runs)` = latest ≤ 10 completed full runs sharing the latest run's dataset version (AC-68); `previousComparable(runs, latest)` (AC-36).
  - `comparison.ts`: `compareRuns(base, head, baseCaseFingerprints, headCaseFingerprints, caseStatuses)` → metric deltas (null-safe), `dataset_diff { added, removed, changed }` (AC-38), `config_diff` (AC-37; skills added / removed / version-changed by id), `case_changes` only when `same_dataset` (AC-40); `assertComparable` → throws for different owners, single-case, not completed (AC-39); older → newer ordering by `ran_at`.
  - `run-state.ts`: allowed transitions `queued→running`, `running→completed|failed`, `queued→failed`; `finalStatus(results)` → `failed` when every case errored (AC-21). Owner deletion is not a transition (the row is deleted, D11), so there is no "owner deleted → failed" rule here.
- **Skills to apply:** onion-architecture (domain ring: no Zod at runtime, no I/O, `import type` from `@devdigest/shared` only), typescript-expert
- **Rules that must hold:** C3
- **Tests:** one test file per policy file (names above): AC-26 same file + overlap = match, adjacent = no match, other file = no match, `./`/`a/`/`b/` prefixes; AC-27 two findings on one expectation and one finding spanning two expectations; AC-28 all four classes; AC-29/AC-30/AC-31 null denominators and "a finding on a `must_not_flag` anchor lowers precision"; AC-32 duplicate and unlabelled do not fail a case; AC-35 partial cost; AC-21 transitions + all-errored → failed; AC-60–AC-62 thresholds, null metrics, no previous comparable run; AC-65/AC-66 segmentation and null gaps; AC-68 sparkline cap 10 + same dataset; AC-37/AC-38/AC-40 diffs; fingerprint stability (same config → same canonical string; skill version change → different) for Definitions/AC-73; NFR perf: 100 cases × 50 findings scored < 100 ms (assert < 1000 ms for margin, log the time).
- **Done when:** `cd server && pnpm exec vitest run test/eval-scoring.test.ts test/eval-metrics.test.ts test/eval-fingerprints.test.ts test/eval-expectations.test.ts test/eval-regression.test.ts test/eval-trend.test.ts test/eval-comparison.test.ts test/eval-run-state.test.ts` passes · `npx eslint src/modules/eval/domain` passes.

### S4. Agents: promote use case + version note — package: server · depends on: S1, S2 · stream: W3
- **Covers:** AC-70, AC-71, AC-72, AC-73
- **Files:** `server/src/modules/agents/domain/types.ts`, `domain/policies.ts`, `domain/ports.ts`, `application/agents.service.ts`, `infrastructure/agents.repository.ts`, `infrastructure/mappers.ts`, `http/presenter.ts` (changed); `server/test/eval-agents-promote.test.ts` (new)
- **Change:**
  - `AgentVersion.note: string | null`; `AgentsRepository.appendVersion(agentId, version, config, note?: string | null)`; mapper reads/writes `note`; presenter adds `note` to the `AgentVersion` DTO.
  - Policy `promotedAgent(current: Agent, target: PromoteTarget): Agent` — copies provider, model, systemPrompt, strategy; `version = current.version + 1`; keeps every other field (AC-71).
  - `AgentsService.promote(workspaceId, agentId, target: { provider, model, systemPrompt, strategy, skillIds: string[] }, note: string): Promise<{ version: number }>` in `uow.run`: load (404 `AgentNotFound`), `save(promotedAgent(...))`, `setSkills(agentId, skillIds.map(id => ({ skillId: id, enabled: true })))`, `appendVersion(id, version, configSnapshotOf(saved, skillIds), note)`. Filtering deleted skills is the caller's job (eval promote use case, S7), so this method stays generic.
- **Skills to apply:** onion-architecture, drizzle-orm-patterns, typescript-expert
- **Rules that must hold:** C3 (agents keeps its own rings; eval never imports it), server INSIGHTS 2026-11-24 (domain type keeps row-compatible field names)
- **Tests:** `eval-agents-promote.test.ts` with an in-memory `AgentsRepository`/UoW fake: version becomes M+1 with the target config and note "Promoted from v3" (AC-70); name/description/ci_fail_on/repo_intel/output_schema/enabled unchanged and earlier versions untouched (AC-71); skill set replaced in the given order (AC-72 input already filtered).
- **Done when:** `cd server && pnpm exec vitest run test/eval-agents-promote.test.ts test/agents-service.test.ts test/agents-domain.test.ts` passes · `npx eslint src/modules/agents` passes.

### S5. Reviews: finding source read for eval capture — package: server · depends on: — · stream: W3
- **Covers:** AC-1, AC-2, AC-3, AC-4, AC-76
- **Files:** `server/src/modules/reviews/application/service.ts` (changed), `server/src/modules/reviews/domain/types.ts` (changed: `FindingSource` type), `server/test/eval-finding-source.test.ts` (new)
- **Change:** `ReviewService.findingSource(workspaceId, findingId): Promise<FindingSource>` — `repo.findingContext` (404 `FindingNotFound` when missing or other workspace), `repo.getRepo(pull.repoId)`, `loadDiff(this.d.git, this.repo, this.d.parseDiff, pull, coords)`; returns `{ finding: { id, file, startLine, endLine, title, severity, category, rationale, acceptedAt, dismissedAt, skillId }, review: { id, agentId }, pull: { number, title, body, base, headSha }, repo: { owner, name }, diffRaw: diff.raw }`. Read-only; no new port methods (all exist).
- **Skills to apply:** onion-architecture, typescript-expert
- **Rules that must hold:** C3, C15 (no logging of the diff)
- **Tests:** `eval-finding-source.test.ts` with fakes: workspace mismatch → `FindingNotFound`; git diff preferred, `pr_files` fallback when git throws; returned `diffRaw` is a snapshot string (mutating the fake's pr_files afterwards does not change an already returned value — the AC-4 freeze itself is proven in S6).
- **Done when:** `cd server && pnpm exec vitest run test/eval-finding-source.test.ts test/reviews-service.test.ts` passes · `npx eslint src/modules/reviews` passes.

### S6. Eval application: cases (draft, create, edit, confirm, delete) — package: server · depends on: S3 · stream: W4
- **Covers:** AC-2, AC-3, AC-4, AC-5, AC-6, AC-7, AC-8, AC-9, AC-11, AC-12, AC-13, AC-14, AC-76 (+ NFR Size cap, NFR Security, UT)
- **Files:** `server/src/modules/eval/application/eval-cases.service.ts`, `server/src/modules/eval/application/capture.ts` (new); `server/test/eval-cases-service.test.ts` (new)
- **Change:**
  - `capture.ts`: `restrictDiff(diffRaw, files)` keeps only `diff --git` sections whose new path ∈ files (pure string split, no parser dependency beyond the injected `DiffParser` for the file list); size check 200 KB.
  - `EvalCasesService` deps `{ cases, findings: FindingSourceReader, agents: AgentConfigReader, skills: SkillReader, parseDiff, ground: typeof groundFindings, clock }`:
    - `draftFromFinding(ws, findingId)`: eligibility (decided + agent, else `EvalFindingNotEligible`), kind from the later timestamp, name = slug of the title, expectation anchored to finding file/lines with labels, input snapshot (D1), warnings, `owner_options` (agent + attributed skill), `source_finding_id`. Persists nothing (AC-3).
    - `create(ws, body)`: owner exists in workspace; finding not already linked (`EvalCaseExists`, AC-8); `validateExpectations` = domain rules + `groundFindings` on synthetic findings against the parsed frozen diff (AC-11, AC-12); status from body (`confirmed` for accepted / `draft` for dismissed is the client default; the server stores what is sent, but `must_not_flag`-only cases from a dismissed finding default to `draft` when the body omits status — AC-5/AC-6).
    - `update` (name / expectations / notes / `status: confirmed` only; same validation; input never touched — AC-13), `confirm` (AC-7), `delete` (AC-14 — results rows are untouched), `get`, `listByOwner` (with `last_result`, AC-9), `linksForFindings` (AC-8).
- **Skills to apply:** onion-architecture (application ring: ports only, no Drizzle/Fastify/Zod runtime), typescript-expert
- **Rules that must hold:** C3, C5 (reuse `groundFindings`, do not reimplement the gate), C15
- **Tests:** `eval-cases-service.test.ts` with in-memory fakes: AC-3 draft does not call `cases.insert`; AC-4 snapshot restricted to the finding's file and unchanged after the fake PR diff changes; AC-2 undecided / no-agent → `EvalFindingNotEligible`; AC-5/AC-6 statuses; AC-7 confirm; AC-8 second create → `EvalCaseExists` with case id; AC-11 file not in diff, range outside every hunk, start > end; AC-12 contradictory; AC-13 update ignores input; AC-14 delete leaves results; AC-76 owner options include the attributed skill; size cap > 200 KB → `EvalDiffTooLarge`.
- **Done when:** `cd server && pnpm exec vitest run test/eval-cases-service.test.ts` passes · `npx eslint src/modules/eval/application` passes.

### S7. Eval application: runs, executor, dashboard, promote — package: server · depends on: S3, S6 · stream: W4
- **Covers:** AC-15, AC-16, AC-17, AC-18, AC-19, AC-20, AC-21, AC-22, AC-23, AC-24, AC-33, AC-34, AC-35, AC-36, AC-37, AC-38, AC-39, AC-40, AC-42, AC-44, AC-47, AC-50, AC-52, AC-54, AC-55, AC-60, AC-63, AC-64, AC-68, AC-69, AC-70, AC-71, AC-72, AC-73, AC-74, AC-77, AC-78, AC-79, AC-80, AC-81, AC-82 (+ NFR Per-case timeout, NFR No model in tests)
- **Files:** `server/src/modules/eval/application/eval-runs.service.ts`, `run-executor.ts`, `eval-dashboard.service.ts`, `eval-promote.service.ts` (new); tests `server/test/eval-runs-service.test.ts`, `eval-run-executor.test.ts`, `eval-sensitivity.test.ts`, `eval-dashboard-service.test.ts`, `eval-promote.test.ts` (new)
- **Change:**
  - `EvalRunsService.startFull(ws, owner)` / `startSingleCase(ws, caseId)`: resolve owner config (agent: `AgentConfigReader`; skill: `SkillReader` + host agent from `SkillEvalSettingsRepository` or default `agentsLinkingSkill` → `EvalNoHostAgent`, AC-77/AC-78); zero confirmed cases → `EvalNoConfirmedCases`, nothing created (AC-19); freeze cases + dataset version + config snapshot + fingerprint (AC-16, AC-79); `createFrozenRun` → conflict → `EvalRunActive(id)` (AC-20, AC-55; single-case runs ignore full runs and vice versa, AC-54); fire `void executor.execute(runId).catch(logError)`; return the queued run (AC-15, AC-50). `runAllAgents(ws)` → started/skipped with reasons, agents only (AC-24, AC-80). `reapInterrupted()` (AC-23). `get`, `detail`, `listByOwner(ws, owner, days)` (≤ 50), `recent(ws)` (20), `compare(ws, baseId, headId)` (AC-37–AC-40).
  - `RunExecutor.execute(runId)`: `markRunning` (false → return, run already deleted with its owner) → resolve LLM (`llmFor(provider)`; failure → `fail(runId, message)`; its `false` is ignored quietly) → per frozen case: parse frozen diff, build engine input from frozen values only (AC-18, AC-79: skill run = host config + that one skill block), `Promise.race` with `timeoutMs` (default 120 000), score with domain functions, `saveCaseResult` (false → return at once: no next case, no `complete`, C14 / AC-81 / A6), progress +1; engine error / timeout → `errored` result with reason (AC-22) → `aggregateRun` + `finalStatus` → `complete` (false → return quietly) (AC-21, AC-33, AC-35). A gone run logs only `info` `eval.run.gone` with the run id, never `logError`. Identical for agent and skill runs.
  - `EvalDashboardService.forOwner(ws, owner, days)` → `EvalOwnerDashboard` (latest completed full, previous comparable, deltas, sparkline, trend, regression with newly failing cases, runs in window incl. single-case labelled, `current_config { version, fingerprint, note }`) (AC-36, AC-52, AC-60, AC-63, AC-64 data, AC-68, AC-73); `workspace(ws)` → agent cards + skill cards (owners that have cases) + 20 recent runs (AC-42, AC-80).
  - `EvalPromoteService.preview(ws, runId)` / `promote(ws, runId)`: only completed full runs whose fingerprint ≠ current (`EvalPromoteNotAllowed`, AC-69); agent run → skills that still exist, version diffs listed (AC-72), `AgentPromoter.promote(..., 'Promoted from vN')` (AC-70, AC-71); skill run → `SkillRestorer.restore(skill_version)` (AC-74). Never touches eval cases or runs.
- **Skills to apply:** onion-architecture, typescript-expert
- **Rules that must hold:** C3, C5, C6, C12, C14, C15
- **Tests:**
  - `eval-runs-service.test.ts`: AC-15 returns `queued` before the executor resolves; AC-16 frozen copy + dataset version + config snapshot; AC-17 editing a case / the agent after start does not change the run's frozen data or its scoring (fake executor reads frozen rows); AC-19 zero confirmed → error, `createFrozenRun` not called; AC-6 draft excluded from a full run; AC-20 second full → `EvalRunActive` with id; AC-54 single-case while full active → both start; AC-55 same case twice → conflict, different cases → both; AC-24 run-all started/skipped reasons (disabled, no cases, active); AC-78 no host agent → error, no run; AC-77 default host = first agent by name linking the skill; AC-80 run-all never starts skill runs; AC-23 `reapInterrupted` marks queued/running `failed` with `interrupted`.
  - `eval-run-executor.test.ts`: AC-18 engine input contains only the frozen diff / PR body / config (no memory, projectDocs, callers, repoMap, intent) — assert on the `EvalEngine` fake's arguments and, with the real container adapter shape, on the keys passed to `reviewPullRequest`; AC-79 skill run passes exactly one skill block; AC-22 provider stub throws on case 2 and a never-resolving stub with `timeoutMs: 20` → `errored` with reason, remaining cases run, errored count = 2, recall denominator includes their `must_find`; AC-21 every case errored → `failed`; missing key → `failed`; AC-81 / A6 owner deleted (one test each for an agent run and a skill run, fake repo drops the run): (a) before start — `markRunning` → false → zero engine calls, zero writes, resolves without throwing; (b) mid-run — `saveCaseResult` → false on case 2 → engine not called for case 3, `complete` / `fail` never called, no write recreates the run, `logError` not called; (c) between last case and `complete` → `complete` false → resolves quietly; AC-33 persisted result fields; AC-25 scorer runs with an LLM stub that throws on any call after the engine finished.
  - `eval-sensitivity.test.ts` (AC-47): real executor + real `reviewPullRequest` + deterministic fake `LLMProvider` whose findings depend on the system prompt (baseline finds the planted issues; "modified" finds a subset plus one unlabelled; "bad" = "Only report style nits…" finds none of the `must_find`); fixture dataset of ≥ 8 cases built in the test (secret-shaped strings at runtime, C11); asserts recall(bad) < recall(baseline) and ≥ 1 metric differs between baseline and modified; also asserts zero calls to any network provider (fake records calls).
  - `eval-dashboard-service.test.ts`: AC-36 deltas only against the previous completed full run with the same dataset version, `null` + hint flag otherwise; AC-52 single-case runs excluded from cards, deltas, trend, sparkline, banner, workspace cards; AC-68; AC-60 regression object with newly failing count and both config versions; AC-73 `current_config.note`; AC-42/AC-80 cards for owners with cases.
  - `eval-promote.test.ts`: AC-69 equal fingerprint → not allowed / `is_current`; AC-70 promoter called with frozen config and "Promoted from v4"; AC-72 deleted skill omitted, changed skill listed as not rolled back; AC-71 no eval case/run writes; AC-74 skill run → restorer called with the run's skill version, host agent untouched.
- **Done when:** `cd server && pnpm exec vitest run test/eval-runs-service.test.ts test/eval-run-executor.test.ts test/eval-sensitivity.test.ts test/eval-dashboard-service.test.ts test/eval-promote.test.ts` passes · `npx eslint src/modules/eval/application` passes.

### S8. Eval infrastructure: Drizzle repositories + mappers — package: server · depends on: S2, S3 · stream: W5
- **Covers:** AC-5, AC-6, AC-7, AC-8, AC-9, AC-14, AC-16, AC-20, AC-23, AC-33, AC-42, AC-55, AC-77, AC-81 (+ NFR API latency, NFR Security)
- **Files:** `server/src/modules/eval/infrastructure/eval-cases.repository.ts`, `eval-runs.repository.ts`, `skill-eval-settings.repository.ts`, `mappers.ts` (new); `server/test/eval-repository.it.test.ts` (new)
- **Change:** implement the S3 ports with Drizzle; every query filters `workspace_id`; jsonb columns parsed with the shared Zod schemas in `mappers.ts` (boundary parse); `createFrozenRun` in one `db.transaction` (run + result rows), catching unique violation `23505` on the partial indexes → `{ conflict: activeRunId }` (re-select the active run); `markRunning` / `saveCaseResult` / `complete` / `fail` are plain `UPDATE … WHERE id` statements (never insert / upsert / `onConflictDoUpdate`) and return `false` when 0 rows changed (C14; `saveCaseResult` updates the result row and the run's progress in one transaction and reports `false` if either is gone); list queries never select `frozen_input`; `last_result` via latest completed-run result per case (`DISTINCT ON (case_id)`); `reapInterrupted` = one `UPDATE … WHERE status IN ('queued','running')`.
- **Skills to apply:** onion-architecture, drizzle-orm-patterns, zod (jsonb parse), typescript-expert
- **Rules that must hold:** C3, C8, C9, C15, C23
- **Tests:** `eval-repository.it.test.ts` (self-skips without Docker): AC-20/AC-55 partial unique indexes reject a second active full run / single-case run of the same case and allow different cases; AC-14 deleting a case keeps result rows (`case_id` set null); AC-81 deleting a skill (through `SkillsRepository.delete`) removes its cases, its runs — including one inserted as `running` — and their result rows; A6 deleting an agent (through `AgentsRepository.delete`) does the same for its cases/runs incl. a `running` one, but not skill runs hosted by it; after either delete, `markRunning` / `saveCaseResult` / `complete` / `fail` on the deleted run id return `false` and no `eval_runs` row with that id exists (no `failed` survivor); AC-8 unique `source_finding_id`; AC-9 `last_result` picks the latest completed run of any scope; AC-23 reaper.
- **Done when:** `cd server && pnpm exec vitest run test/eval-repository.it.test.ts` passes (or reports skipped without Docker) · `npx eslint src/modules/eval/infrastructure` passes.

### S9. Eval HTTP routes, module factory, error codes — package: server · depends on: S1, S6, S7, S8 · stream: W5
- **Covers:** AC-3, AC-5, AC-7, AC-8, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-15, AC-19, AC-20, AC-24, AC-33, AC-37, AC-42, AC-44, AC-50, AC-55, AC-69, AC-70, AC-74, AC-75, AC-77, AC-78 (+ NFR Security)
- **Files:** `server/src/modules/eval/http/routes.ts`, `http/schemas.ts`, `http/presenter.ts`, `server/src/modules/eval/index.ts` (new); `server/src/modules/index.ts`, `server/src/platform/errors.ts` (changed)
- **Change:** every route in §4 "API and contracts": Zod params/body/query schemas from `@devdigest/shared` (`EvalCaseCreate.strict()`, `EvalCaseUpdate.strict()`, `days` enum 7/30/90 default 30, `finding_ids` ≤ 500); handler = parse → `getContext` → one service call → presenter → status (201 create, 202 run start, 204 delete). Presenter maps domain → snake_case DTOs. `index.ts` mounts routes with `c.evalCasesService`, `c.evalRunsService`, `c.evalDashboardService`, `c.evalPromoteService`, `c.skillEvalSettings…`. Register `eval` in `modules/index.ts`. Add the 13 codes to `DOMAIN_STATUS`. Read the "API map" in `server/README.md` first.
- **Skills to apply:** onion-architecture, fastify-best-practices, zod, typescript-expert
- **Rules that must hold:** C3, C4, C15, server INSIGHTS 2026-11-25 (optional POST body is `null` → use `.nullish().transform` for body-less POSTs such as `/eval-cases/:id/confirm`, `/eval-runs/:id/promote`, `/agents/:id/eval-runs`)
- **Tests:** covered by `eval-routes.it.test.ts` (S11) and `test/routes-smoke.test.ts` if it enumerates modules (update only if it asserts a module list).
- **Done when:** `cd server && npx eslint src/modules/eval src/modules/index.ts src/platform/errors.ts` passes.

### S10. Composition root wiring + boot reaper — package: server · depends on: S4, S5, S9 · stream: W5
- **Covers:** AC-4, AC-18, AC-23, AC-70, AC-74, AC-79 (wiring of every eval port)
- **Files:** `server/src/platform/container.ts`, `server/src/app.ts`, `server/src/modules/agents/index.ts`, `server/src/modules/skills/index.ts` (changed)
- **Change:**
  - Container getters: `agentsService`, `skillsService` (moved construction from the two module factories; factories now read `c.agentsService` / `c.skillsService`); `evalCasesService`, `evalRunsService`, `evalDashboardService`, `evalPromoteService`, `skillEvalSettingsService` built with Drizzle repos (`new` only here) and adapters: `FindingSourceReader` → `c.reviewService.findingSource`; `AgentConfigReader` → `agentsRepo.getById` + `getVersion(agent.version).note` + `skillsRepo.listEnabledForAgent`; `SkillReader` → `skillsRepo.getById`; `agentsLinkingSkill` → `agentsRepo.list` + `skillLinks`; `AgentPromoter` → `c.agentsService.promote`; `SkillRestorer` → `c.skillsService.restoreVersion`; `EvalEngine` → `reviewPullRequest` (from `@devdigest/reviewer-core`) mapping `outcome.review.findings` / `outcome.dropped` / tokens / cost; `llmFor` → `c.llm(provider)`; `parseDiff` → `parseUnifiedDiff`; `hash` → sha256 hex; `logError` → `this.logger.warn({ event, …errFields })` (no payloads, C15).
  - `app.ts`: after the reviews reaper (`app.ts:81-86`) and before modules register, `await container.evalRunsService.reapInterrupted()` in its own try/catch, log `{ reaped }`.
- **Skills to apply:** onion-architecture (composition-root reference), fastify-best-practices, typescript-expert
- **Rules that must hold:** C3, C5, C6, C15, server INSIGHTS 2026-11-28 (logger passed at construction, not a mutable field)
- **Tests:** wiring is proven by `eval-routes.it.test.ts` (S11): the real app with injected `MockLLMProvider` runs a full eval end to end; boot reaper: insert a `running` eval run, build a second app on the same DB, the run is `failed` / `interrupted` (AC-23). Existing `agents`/`skills` route suites keep passing.
- **Done when:** `cd server && npx eslint src/platform src/app.ts src/modules/agents/index.ts src/modules/skills/index.ts` passes (`test/architecture.test.ts` runs at the join point).

### S11. L06 harness: verify script, integration test, contract parity, homework dataset — package: server · depends on: S10 · stream: W5
- **Covers:** AC-45, AC-46, AC-48, AC-49, AC-82 (+ AC-8, AC-11, AC-12, AC-14, AC-15, AC-19, AC-20, AC-23, AC-55, AC-70, AC-71, AC-74, AC-81 at the HTTP level; NFR No model in tests, NFR Security)
- **Files:** `server/package.json` (changed: scripts only), `server/test/eval-contracts-parity.test.ts`, `server/test/eval-routes.it.test.ts`, `server/src/db/seed-eval.ts`, `server/test/eval-seed-dataset.test.ts` (new)
- **Change:**
  - `"verify:l06": "vitest run test/eval-"` (selects every `test/eval-*` file incl. the self-skipping `*.it.test.ts`), and `"db:seed:eval": "tsx src/db/seed-eval.ts"`.
  - `eval-contracts-parity.test.ts`: read `src/vendor/shared/contracts/eval.ts`, `contracts/knowledge.ts`, `contracts/eval-ci.ts`, `index.ts` and the client copies (`../client/src/vendor/shared/…`) with `fs`; assert byte equality; also assert `eval.ts` imports only `zod` (AC-46).
  - `eval-routes.it.test.ts` (Docker-gated via `dockerAvailable()`): migrations applied by the helper; seed workspace, agent, skill, PR with `pr_files` patches, review + accepted and dismissed findings; inject `MockLLMProvider` (and `MockSecretsProvider`); exercise draft → create (201) → duplicate (409) → bad expectations (422) → snapshot change ignored/rejected (422) → confirm → start run (202) → second start (409 with `active_run_id`) → poll until `completed` → detail → compare → promote (new version, history unchanged) → single-case run → delete case (past detail unchanged) → delete skill via `DELETE /skills/:id` (its cases list empty, `GET /eval-runs/:id` of its run → 404; AC-81) → delete a second agent with cases and a run via `DELETE /agents/:id` (same checks; A6) → zero confirmed cases (409) → other-workspace ids → 404; boot reaper (AC-23).
  - `seed-eval.ts` (P1): idempotent (keyed by case name + owner) — ≥ 8 `confirmed` cases on the first seeded agent with synthetic frozen diffs: ≥ 5 cases with `must_find`, ≥ 2 with `must_not_flag`; secret-shaped content built at runtime (C11). Exports the fixture builder so the test can import it without a DB.
  - `eval-seed-dataset.test.ts`: the fixture has ≥ 8 cases, ≥ 2 with `must_not_flag`, ≥ 5 with `must_find`, every expectation passes the same validation the service uses (AC-49).
- **Skills to apply:** drizzle-orm-patterns (seed), typescript-expert
- **Rules that must hold:** C9, C10, C11, C13
- **Tests:** the files above.
- **Done when:** `cd server && pnpm verify:l06` passes offline (integration file skipped without Docker; with Docker: `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run test/eval-routes.it.test.ts` passes).

### S12. Client data layer for evals — package: client · depends on: S1 · stream: W6
- **Covers:** AC-43 (+ data for AC-3, AC-9, AC-15, AC-24, AC-34–AC-37, AC-42, AC-50, AC-56, AC-63, AC-69–AC-74, AC-77), AC-29, AC-30, AC-31, AC-35 (display rules)
- **Files:** `client/src/lib/hooks/eval.ts`, `client/src/lib/hooks/eval.test.tsx`, `client/src/lib/eval-format.ts`, `client/src/lib/eval-format.test.ts` (new)
- **Change:**
  - `evalQueries` `queryOptions` factories: `ownerCases(kind, id)`, `case(id)`, `caseLinks(findingIds)`, `draft(findingId)` (enabled on demand), `ownerDashboard(kind, id, days)`, `ownerRuns(kind, id, days)`, `run(id)`, `compare(base, head)`, `workspace()`, `promotePreview(runId)`, `skillSettings(skillId)`; keys `["eval", …]`. `refetchInterval` = `hasActiveRun(data) ? 3000 : false` (AC-43).
  - Mutations: `useCreateEvalCase`, `useUpdateEvalCase`, `useConfirmEvalCase`, `useDeleteEvalCase`, `useStartOwnerRun`, `useStartCaseRun`, `useRunAllAgents`, `usePromoteRun`, `useSetSkillHostAgent`; invalidate `["eval"]` sub-keys on success; 409 `eval_run_active` surfaces `active_run_id` through `ApiError`.
  - `eval-format.ts` (pure, cross-route): `formatMetric(null) → "—"`, percent formatting, `formatCost(cost, partial)` (≥ prefix + partial flag), `configVersionLabel(run, comparedRuns)` → `vN` / `vN*` / `sN` / `sN*`, `datasetLabel(version, count)`.
- **Skills to apply:** frontend-ui-architecture (data-and-logic), react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C2, C16, C21
- **Tests:** `eval.test.tsx`: AC-43 polls every ≤ 5 s while a run is `running` and stops when none is active (fake timers + `notifyManager.setScheduler`); mutation invalidation. `eval-format.test.ts`: null → "—" (AC-29/AC-30/AC-31), partial cost (AC-35), `vN*` when two runs share `vN` with different fingerprints.
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/lib/hooks/eval.test.tsx src/lib/eval-format.test.ts` passes · `npx eslint src/lib/hooks/eval.ts src/lib/eval-format.ts` passes.

### S13. Shared eval overview components: metric cards, sparkline, banner, trend chart — package: client · depends on: S12 · stream: W6
- **Covers:** AC-36, AC-60, AC-61, AC-62, AC-63, AC-64, AC-65, AC-66, AC-67, AC-68 (+ NFR Accessibility)
- **Files:** `client/src/components/eval/MetricCards/{MetricCards.tsx,index.ts,styles.ts,MetricCards.test.tsx}`, `client/src/components/eval/Sparkline/{Sparkline.tsx,index.ts,helpers.ts,helpers.test.ts}`, `client/src/components/eval/RegressionBanner/{RegressionBanner.tsx,index.ts,styles.ts,RegressionBanner.test.tsx}`, `client/src/components/eval/TrendChart/{TrendChart.tsx,index.ts,helpers.ts,helpers.test.ts,styles.ts,TrendChart.test.tsx}` (new), `client/messages/en/eval.json` (rewritten)
- **Design:** `docs/features/eval-pipeline/design/03-eval-dashboard-agent-runs.png` (banner, three metric cards with sparklines and deltas, METRIC TREND chart with legend and 0.6–1.0 axis), `docs/features/eval-pipeline/design/05-agent-editor-evals-tab.png` (metric cards in the Evals tab), `docs/features/eval-pipeline/design/02-eval-dashboard-all-agents.png` (card sparklines)
- **Change:**
  - `MetricCards`: recall / precision / grounding pass rate (label "CITATION ACCURACY" per design is the grounding pass rate) + invalid citations, pass count, errored count, cost; delta vs previous comparable run or the hint "no comparable previous run" (AC-36); sparkline per card (AC-68).
  - `Sparkline` + `helpers.ts`: pure `sparkPath(values, w, h)` skipping nulls.
  - `RegressionBanner`: regressed metrics with drop in points, newly failing count, both config versions, improved metrics (AC-61), "Compare" button via `onCompare(baseRunId, headRunId)` prop; `role="alert"`, icon + text (C20).
  - `TrendChart` (SVG, P2) + `helpers.ts`: `segmentSeries(points)` splits at `dataset_changed_from_previous` and at null values (AC-65, AC-66); x positions oldest → newest; markers labelled "Case set changed"; each point a focusable `<circle tabIndex={0} aria-label=…>` opening the tooltip on hover **and** focus with run time, model, config version, dataset + case count, cost (partial), trials, three metrics, and the "Different case set from previous run — not directly comparable" line (AC-64, AC-65); fewer than two points → single point or empty state "No eval runs in this period" with a "Run eval" `onRunEval` action and the hint (AC-67); window selector 7 / 30 / 90 is owned by the parent (prop `days`, `onDaysChange`) (AC-63).
  - `eval.json`: replace the dead keys with the keys these components use (`metrics.*`, `banner.*`, `trend.*`, `window.*`).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C16, C17, C18, C20
- **Tests:** `MetricCards.test.tsx` (AC-36 delta vs hint; AC-68 sparkline renders only given points), `Sparkline/helpers.test.ts`, `RegressionBanner.test.tsx` (AC-60 content + Compare callback; AC-61 improved metrics; AC-62 renders nothing for `null`), `TrendChart/helpers.test.ts` (AC-65 segmentation, AC-66 null gap not zero), `TrendChart.test.tsx` (AC-63 one point per run oldest left; AC-64 tooltip on `fireEvent.focus` and `mouseEnter`; AC-65 marker + tooltip warning; AC-67 empty state + hint).
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/components/eval` passes · `npx eslint src/components/eval` passes.

### S14. Runs table, compare modal, promote dialog, owner overview — package: client · depends on: S13 · stream: W7
- **Covers:** AC-34, AC-35, AC-37, AC-38, AC-39, AC-40, AC-44, AC-52, AC-60, AC-63, AC-69, AC-70, AC-72, AC-73, AC-74 (+ NFR Accessibility, NFR Cost guard)
- **Files:** `client/src/components/eval/RunsTable/{RunsTable.tsx,index.ts,styles.ts,helpers.ts,helpers.test.ts,RunsTable.test.tsx}`, `client/src/components/eval/CompareModal/{CompareModal.tsx,index.ts,styles.ts,helpers.ts,helpers.test.ts,CompareModal.test.tsx}`, `client/src/components/eval/PromoteDialog/{PromoteDialog.tsx,index.ts,PromoteDialog.test.tsx}`, `client/src/components/eval/OwnerEvalOverview/{OwnerEvalOverview.tsx,index.ts,styles.ts,OwnerEvalOverview.test.tsx}` (new), `client/messages/en/evalRuns.json` (new)
- **Design:** `docs/features/eval-pipeline/design/03-eval-dashboard-agent-runs.png` (RECENT RUNS table with checkboxes, "2 selected", Compare button, bar + percent cells), `docs/features/eval-pipeline/design/04-compare-runs-modal.png` (compare modal, deltas, config diff, "Promote vN" / "Current config"), `docs/features/eval-pipeline/design/05-agent-editor-evals-tab.png` (run history inside the Evals tab)
- **Change:**
  - `RunsTable`: newest first; columns status (icon + text), ran at, duration, model, config version (`configVersionLabel`), dataset label, recall / precision / grounding (bar + %), invalid citations, pass, errored, cost (partial); single-case rows labelled "single case · <case name>" without checkboxes (AC-52); checkbox selection; `helpers.canCompare(selected)` → exactly two full completed runs of the same owner (AC-39); "Compare" button disabled otherwise (AC-44).
  - `CompareModal` (`Modal` from `@devdigest/ui`, focus trap, Escape): metric rows with deltas older → newer (AC-37); system-prompt line diff via `helpers.lineDiff(a, b)` (pure LCS), model / provider / strategy changes, skills added / removed / version-changed; dataset warning "Different case sets — metrics are not directly comparable" with added / removed / changed counts and de-emphasised deltas (AC-38); case status changes list when datasets are equal (AC-40); per run "Promote vN" / "Promote sN" when promotable, else "Current config" (AC-69).
  - `PromoteDialog`: loads `promotePreview`, shows frozen vs current diff, "deleted — will be omitted" / "now sK, run used sJ — skill body not rolled back" (AC-72), confirm → `usePromoteRun`; after success the overview shows "vM+1 · promoted from vN" from `current_config.note` (AC-73); skill run text says the skill body is restored and the host agent is unchanged (AC-74).
  - `OwnerEvalOverview` (composes S13 + S14 for one owner, used by the per-owner dashboard and both Evals tabs): window selector (default 30, AC-63; filters the trend and the runs table), banner → opens `CompareModal` with its runs (AC-60), metric cards, trend chart, runs table, "Run eval" with a confirm dialog that shows the number of confirmed cases (NFR Cost guard). Props: `ownerKind`, `ownerId`, optional header slot.
- **Skills to apply:** frontend-ui-architecture (compound components, no component inside component), react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C16, C17, C18, C20
- **Tests:** `RunsTable.test.tsx` (AC-34 every column incl. "—" and partial cost; AC-52 single-case label; AC-39 compare disabled for 1/3 runs, single-case, different owners; AC-44 newest first with checkboxes), `RunsTable/helpers.test.ts`, `CompareModal.test.tsx` (AC-37, AC-38 warning + counts, AC-40 case changes, AC-69 Promote vs Current config; Escape closes), `CompareModal/helpers.test.ts` (line diff), `PromoteDialog.test.tsx` (AC-70 confirm calls the mutation; AC-72 omitted / not rolled back lines; AC-74 skill wording), `OwnerEvalOverview.test.tsx` (AC-73 promoted label; cost-guard dialog shows N cases; AC-63 window change refetches with `days`).
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/components/eval/RunsTable src/components/eval/CompareModal src/components/eval/PromoteDialog src/components/eval/OwnerEvalOverview` passes · `npx eslint src/components/eval/RunsTable src/components/eval/CompareModal src/components/eval/PromoteDialog src/components/eval/OwnerEvalOverview` passes (W8 edits sibling folders in parallel).

### S15. Eval case modal and case list — package: client · depends on: S12 · stream: W8
- **Covers:** AC-3, AC-9, AC-10, AC-11, AC-12, AC-13, AC-14, AC-50, AC-51, AC-53, AC-56, AC-57, AC-58, AC-59, AC-76 (+ NFR Accessibility, NFR Security, UT)
- **Files:** `client/src/components/eval/EvalCaseModal/{EvalCaseModal.tsx,index.ts,styles.ts,constants.ts,helpers.ts,helpers.test.ts,hooks/useRunOnSave.ts,hooks/useEvalCaseForm.ts,EvalCaseModal.test.tsx}`, `client/src/components/eval/CaseList/{CaseList.tsx,index.ts,styles.ts,helpers.ts,CaseList.test.tsx}` (new), `client/messages/en/evalCases.json` (new; also holds the FindingCard action keys used by S17: `findingAction.turnInto`, `findingAction.open`, `findingAction.decideFirst`, `findingAction.noAgent`)
- **Design:** `docs/features/eval-pipeline/design/06-eval-case-editor-modal.png` (modal: name, Diff / Files / PR meta tabs, expectations JSON editor with live "valid JSON" state, last-run area, Run case / Run on save / Save), `docs/features/eval-pipeline/design/05-agent-editor-evals-tab.png` (case rows: name, status, "expected N, got M", severity · category chip, Run case), `docs/features/eval-pipeline/design/07-skill-editor-evals-tab.png` (same list in the skill tab), `docs/features/eval-pipeline/design/01-finding-card-turn-into-eval-case.png` (modal opened from a finding). The "New eval case" button in screens 05/07 is **not** built (spec Non-goal).
- **Change:**
  - `EvalCaseModal` (modes `create-from-draft` / `edit`): name field; read-only input tabs Diff (plain-text `<pre>`), Files, PR meta (C18); expectations JSON textarea with live validation via `helpers.validateExpectationsText(text, frozenDiff)` → `EvalExpectations.safeParse` (runtime import from `@/vendor/shared/contracts/eval`, C2) + `start ≤ end` + file in frozen diff + range intersects a hunk (`helpers.hunkLines(diff)` parses `@@ -a,b +c,d @@`) + contradictory overlap (AC-11, AC-12); error shown next to the editor; Save disabled while invalid or when the draft has `diff_unavailable` / `diff_too_large` ("Cannot capture diff for this file"); server 422 shown the same way; owner choice radio when `owner_options` has a skill (AC-76); status: accepted → confirmed, dismissed → draft (AC-5, AC-6 defaults); last-run area with status, "expected N, got M", duration, cost (AC-53); "Run case" disabled with tooltip "Save changes first" while dirty (AC-51); "Run on save" toggle via `useRunOnSave` (localStorage, default off, AC-59): after a successful create/update start a single-case run and show its progress (AC-56); a 409 `eval_run_active` keeps the save and shows "A run of this case is already in progress" (AC-58); no run when validation or the save fails (AC-57). Confirm button for drafts (AC-7). Focus trap + Escape via the `@devdigest/ui` modal.
  - `CaseList`: rows with name, status (passed / failed / errored / never run / draft, icon + text), "expected N finding(s), got M" from `last_result`, severity · category chip of the first `must_find` or "no must_find" (AC-9); row actions Run case (AC-50), Open (modal), Delete with a confirmation dialog (AC-14).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library, zod, typescript-expert
- **Rules that must hold:** C2, C16, C17, C18, C20
- **Tests:** `EvalCaseModal.test.tsx`: AC-3 opening from a draft and cancelling makes no create call; AC-10 tabs + editable JSON + last result; AC-11 each validation error blocks Save; AC-12 contradictory; AC-13 input tabs are read-only; AC-51 dirty → Run case disabled with tooltip; AC-53 last-run area; AC-56 toggle on → run starts after save; AC-57 invalid / server-rejected save → no run; AC-58 409 → message, save kept; AC-59 default off, persisted in localStorage, status unchanged; AC-76 owner choice; Escape closes. `helpers.test.ts`: hunk parsing and every validation branch. `CaseList.test.tsx`: AC-9 row text + chip + "no must_find"; AC-14 delete asks for confirmation; AC-50 Run case calls the single-case mutation.
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/components/eval/EvalCaseModal src/components/eval/CaseList` passes · `npx eslint src/components/eval/EvalCaseModal src/components/eval/CaseList` passes.

### S16. Eval Dashboard routes + sidebar entry — package: client · depends on: S14 · stream: W9
- **Covers:** AC-24, AC-41, AC-42, AC-43, AC-44, AC-75, AC-80
- **Files:** `client/src/app/eval/page.tsx`, `client/src/app/eval/_components/EvalDashboardView/{EvalDashboardView.tsx,index.ts,styles.ts,EvalDashboardView.test.tsx}`, `client/src/app/eval/_components/OwnerDashboardView/{OwnerDashboardView.tsx,index.ts,OwnerDashboardView.test.tsx}`, `client/src/app/eval/agents/[id]/page.tsx`, `client/src/app/eval/skills/[id]/page.tsx` (new), `client/src/vendor/ui/nav.ts` (changed, vendored), `client/messages/en/evalDashboard.json` (new)
- **Design:** `docs/features/eval-pipeline/design/02-eval-dashboard-all-agents.png` (agent cards with model, last run vN · time · pass, sparkline, RECALL / PREC / CITE; RECENT EVAL RUNS · ALL AGENTS table; "Run all agents"), `docs/features/eval-pipeline/design/03-eval-dashboard-agent-runs.png` (per-agent page: "All agents" back link, title + model chip, agent switcher, 30 days, Run eval)
- **Change:**
  - NAV: add `{ key: "eval", label: "Eval Dashboard", icon: <gauge-like icon available in vendor/ui icons>, href: "/eval" }` to SKILLS LAB after Conventions (AC-41); note the vendored change in the PR (C19).
  - `/eval` → `EvalDashboardView`: agent cards (owners with cases; name, model, last run config version, time, pass count, last completed recall / precision / grounding, sparkline) linking to `/eval/agents/:id` (AC-42, AC-44); "Skills" section with skill cards (host model, `sN`, pass count, metrics) linking to `/eval/skills/:id` (AC-80); recent runs table (20, status incl. queued/running/completed/failed, skill runs labelled "skill") (AC-42, AC-80); "Run all agents" → result summary of started / skipped with reasons (AC-24); polling through the hook (AC-43).
  - `/eval/agents/[id]` and `/eval/skills/[id]` → `OwnerDashboardView` = breadcrumbs + back link + `OwnerEvalOverview` (AC-44, AC-75). Pages only read params and render the view.
- **Skills to apply:** frontend-ui-architecture, next-best-practices (App Router params in Next 15.5, `"use client"` only on view files), react-best-practices, react-testing-library
- **Rules that must hold:** C16, C17, C19, C20
- **Tests:** `EvalDashboardView.test.tsx` (AC-42 cards + 20-row table; AC-80 Skills section + "skill" label; AC-24 run-all summary; AC-43 status refresh via the hook mock); `OwnerDashboardView.test.tsx` (AC-44 runs newest first with checkboxes; AC-75 skill owner variant); AC-41 asserted in `EvalDashboardView.test.tsx` or the existing app-shell test by checking `NAV` contains `/eval` under "SKILLS LAB".
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/app/eval` passes · `npx eslint src/app/eval src/vendor/ui/nav.ts` passes.

### S17. Agent and skill Evals tabs + FindingCard action — package: client · depends on: S14, S15 · stream: W9
- **Covers:** AC-1, AC-2, AC-8, AC-9, AC-15, AC-36, AC-75, AC-76, AC-77, AC-78
- **Files:** `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts,AgentEditor.test.tsx}` (changed), `client/src/app/agents/[id]/_components/AgentEditor/_components/EvalsTab/{EvalsTab.tsx,index.ts,styles.ts,EvalsTab.test.tsx}` (new), `client/src/app/skills/_components/SkillPanel/{SkillPanel.tsx,constants.ts}` (changed), `client/src/app/skills/_components/SkillPanel/_components/EvalsTab/{EvalsTab.tsx,index.ts,styles.ts,HostAgentPicker.tsx,EvalsTab.test.tsx}` (new), `client/src/app/repos/[repoId]/pulls/[number]/_components/TurnIntoEvalAction/{TurnIntoEvalAction.tsx,index.ts,helpers.ts,helpers.test.ts,TurnIntoEvalAction.test.tsx}` (new), `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/{FindingCard.tsx,FindingCard.test.tsx}`, `.../FindingsPanel/FindingsPanel.tsx`, `.../DiffTab/DiffTab.tsx` (changed), `client/messages/en/agents.json`, `client/messages/en/skills.json` (changed: tab labels)
- **Design:** `docs/features/eval-pipeline/design/05-agent-editor-evals-tab.png` (agent Evals tab), `docs/features/eval-pipeline/design/07-skill-editor-evals-tab.png` (skill Evals tab with host agent), `docs/features/eval-pipeline/design/01-finding-card-turn-into-eval-case.png` (action next to Accept / Dismiss / Learn / Reply)
- **Change:**
  - Agent editor: add `{ key: "evals", labelKey: "editor.tabs.evals", icon: … }` to `TABS`; `AgentEditor` renders `EvalsTab` for `?tab=evals`. `EvalsTab` = `OwnerEvalOverview` (metric cards with deltas, banner, trend, history, "Run all evals" with cost guard — AC-15, AC-36) + `CaseList` + `EvalCaseModal` for open/edit (AC-9).
  - Skill panel: add an `evals` tab (`needsSkill: true`); `EvalsTab` = `HostAgentPicker` (workspace agents, default marked, `useSetSkillHostAgent`, AC-77; "Pick a host agent" shown when none, and the run button surfaces the 409 `eval_no_host_agent` message — AC-78) + the same overview and case list scoped to the skill (AC-75).
  - `TurnIntoEvalAction`: `helpers.actionState(finding, agentId, link)` → `create` | `open` | `disabled:decide` | `disabled:no_agent` (AC-1, AC-2, AC-8); button with tooltip; `create` loads the draft (`evalQueries.draft`) and opens `EvalCaseModal` (AC-3, AC-76); `open` opens the linked case. Strings from `evalCases` namespace.
  - `FindingCard` gets optional props `agentId?: string | null` and `evalLink?: EvalCaseLink | null` and renders `TurnIntoEvalAction` in the action row; `FindingsPanel` / `DiffTab` pass the review's `agent_id` and the link from one `evalQueries.caseLinks(findingIds)` query per PR.
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C16, C17 (FindingCard / FindingsPanel / DiffTab / AgentEditor / SkillPanel tests now also wrap `evalCases`, `eval`, `evalRuns`), C18, C20
- **Tests:** `TurnIntoEvalAction.test.tsx` + `helpers.test.ts` (AC-1 enabled for accepted and dismissed; AC-2 tooltips "Accept or dismiss first" / "No agent for this review"; AC-8 "Open eval case" opens the existing case); `FindingCard.test.tsx` (action rendered next to the existing actions); agent `EvalsTab.test.tsx` (AC-9 list, AC-15 run start + confirm dialog, AC-36 cards); skill `EvalsTab.test.tsx` (AC-75 same sections, AC-77 default host + change, AC-78 message); `AgentEditor.test.tsx` (Evals tab selectable).
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/app/agents src/app/skills src/app/repos` passes · `npx eslint src/app/agents src/app/skills 'src/app/repos/[repoId]/pulls'` passes (quote the path: zsh treats `[repoId]` as a glob).

### Contracts & migrations
- `server/src/vendor/shared/contracts/{eval.ts (new), knowledge.ts, eval-ci.ts}` + `index.ts` → copy to `client/src/vendor/shared/` byte-identically; `scripts/check-contracts.sh` (diff + runtime-import gate for `contracts/eval.ts`) — S1, verified at the join point.
- Migrations: `0020_*` expand (adds only: new eval columns, `eval_run_results`, `skill_eval_settings`, `agent_versions.note`, partial unique indexes, CHECKs, FK change on `eval_runs.case_id`) then `0021_*` contract (drops only: legacy eval columns). `pnpm db:generate` twice (no prompt), then `pnpm db:migrate` on the dev DB after the throwaway check — S2.
- No reviewer-core change; server typecheck still covers it.

### Verification
| Package | Commands (in this order) |
|---------|--------------------------|
| root | `./scripts/check-contracts.sh` |
| server | `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` (includes `test/architecture.test.ts`) · `npx eslint .` · `pnpm verify:l06` · with Docker: `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run .it.test` |
| client | `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .` |
| reviewer-core | not changed — covered by the server typecheck (do not edit `reviewer-core/**`) |
| browser (main session, after the join point) | `./scripts/dev.sh`, `cd server && pnpm db:migrate && pnpm db:seed:eval`; open `/eval`, `/eval/agents/<id>`, the agent Evals tab, a skill Evals tab, and a PR with an accepted finding (fojor/crm #2 has real patches — root INSIGHTS 2026-11-30); check the vendored-NAV entry, `?tab=evals`, modal Escape / focus, chart keyboard focus, and AC-49 (≥ 8 confirmed cases). A real-model run needs a provider key (root INSIGHTS 2026-12-05). |

### AC coverage
| AC | Steps | Test that proves it (file › case) |
|----|-------|-----------------------------------|
| AC-1 | S5, S17 | `TurnIntoEvalAction.test.tsx` › enabled for accepted and dismissed findings |
| AC-2 | S5, S6, S17 | `TurnIntoEvalAction.test.tsx` › disabled tooltips; `eval-cases-service.test.ts` › not eligible |
| AC-3 | S5, S6, S15 | `eval-cases-service.test.ts` › draft persists nothing; `EvalCaseModal.test.tsx` › cancel makes no create call |
| AC-4 | S5, S6, S10 | `eval-cases-service.test.ts` › snapshot restricted and unchanged after PR diff changes; `eval-finding-source.test.ts` |
| AC-5 | S2, S6, S8 | `eval-cases-service.test.ts` › accepted → confirmed with source link; `eval-routes.it.test.ts` › create 201 |
| AC-6 | S2, S6, S7 | `eval-runs-service.test.ts` › draft excluded from a full run |
| AC-7 | S6, S8 | `eval-cases-service.test.ts` › confirm; `eval-routes.it.test.ts` › confirm then run includes it |
| AC-8 | S2, S6, S8, S17 | `eval-routes.it.test.ts` › duplicate 409; `TurnIntoEvalAction.test.tsx` › "Open eval case" |
| AC-9 | S6, S8, S15, S17 | `CaseList.test.tsx` › row text, status, chip; `eval-repository.it.test.ts` › last_result |
| AC-10 | S9, S15 | `EvalCaseModal.test.tsx` › tabs, editable JSON, last result |
| AC-11 | S3, S6, S15 | `EvalCaseModal/helpers.test.ts` › each branch; `eval-routes.it.test.ts` › 422 |
| AC-12 | S3, S6, S15 | `eval-expectations.test.ts` › contradictory; `eval-routes.it.test.ts` › 422 |
| AC-13 | S1, S6, S9 | `eval-routes.it.test.ts` › update with `input` → 422 |
| AC-14 | S2, S6, S8, S15 | `eval-repository.it.test.ts` › results kept after case delete; `CaseList.test.tsx` › confirmation dialog |
| AC-15 | S7, S9, S17 | `eval-routes.it.test.ts` › start returns 202 queued; `eval-runs-service.test.ts` › queued before executor resolves |
| AC-16 | S2, S7, S8 | `eval-runs-service.test.ts` › frozen cases, dataset version, config snapshot |
| AC-17 | S7 | `eval-runs-service.test.ts` › edits after start do not change the run's data or scoring |
| AC-18 | S7, S10 | `eval-run-executor.test.ts` › engine input contains only frozen diff / PR body / config |
| AC-19 | S7, S9 | `eval-runs-service.test.ts` › zero confirmed → error, nothing created; `eval-routes.it.test.ts` › 409 |
| AC-20 | S2, S7, S8 | `eval-repository.it.test.ts` › partial unique index; `eval-runs-service.test.ts` › conflict with active id |
| AC-21 | S3, S7, S8 | `eval-run-state.test.ts` › transitions; `eval-run-executor.test.ts` › all errored → failed, owner deleted → no `fail` call; `eval-repository.it.test.ts` › no `failed` survivor after owner delete |
| AC-22 | S3, S7 | `eval-run-executor.test.ts` › throw + timeout → errored, others continue, recall counts misses |
| AC-23 | S7, S8, S10 | `eval-runs-service.test.ts` › reapInterrupted; `eval-routes.it.test.ts` › boot reaper marks interrupted |
| AC-24 | S7, S16 | `eval-runs-service.test.ts` › run-all started/skipped; `EvalDashboardView.test.tsx` › summary |
| AC-25 | S3, S7 | `eval-run-executor.test.ts` › scorer with throwing LLM stub; `eval-scoring.test.ts` (pure signature) |
| AC-26 | S3 | `eval-scoring.test.ts` › overlap / adjacent / other file / prefixes |
| AC-27 | S3 | `eval-scoring.test.ts` › one-to-one assignment ordering |
| AC-28 | S3 | `eval-scoring.test.ts` › four classifications |
| AC-29 | S3, S12 | `eval-metrics.test.ts` › recall incl. errored, null; `eval-format.test.ts` › "—" |
| AC-30 | S3 | `eval-metrics.test.ts` › must_not_flag finding lowers precision; null |
| AC-31 | S3 | `eval-metrics.test.ts` › grounding pass rate and invalid citations from kept/dropped |
| AC-32 | S3 | `eval-scoring.test.ts` › passed rules |
| AC-33 | S2, S7, S8 | `eval-run-executor.test.ts` › persisted result fields; `eval-routes.it.test.ts` › run detail |
| AC-34 | S7, S14 | `RunsTable.test.tsx` › every column |
| AC-35 | S3, S12, S14 | `eval-metrics.test.ts` › partial cost; `eval-format.test.ts` › partial marker |
| AC-36 | S3, S7, S13 | `eval-dashboard-service.test.ts` › comparable delta; `MetricCards.test.tsx` › hint |
| AC-37 | S3, S7, S14 | `CompareModal.test.tsx` › metrics, deltas, config diff; `eval-comparison.test.ts` |
| AC-38 | S3, S14 | `CompareModal.test.tsx` › warning + counts, de-emphasised; `eval-comparison.test.ts` › dataset diff |
| AC-39 | S3, S14 | `RunsTable.test.tsx` › Compare disabled cases |
| AC-40 | S3, S14 | `CompareModal.test.tsx` › case status changes |
| AC-41 | S16 | `EvalDashboardView.test.tsx` › NAV has Eval Dashboard under SKILLS LAB |
| AC-42 | S7, S16 | `EvalDashboardView.test.tsx` › cards + 20 recent runs; `eval-dashboard-service.test.ts` |
| AC-43 | S12, S16 | `lib/hooks/eval.test.tsx` › polls while active, stops after |
| AC-44 | S14, S16 | `OwnerDashboardView.test.tsx` › runs newest first with checkboxes |
| AC-45 | S11 | `cd server && pnpm verify:l06` green offline |
| AC-46 | S1, S11 | `eval-contracts-parity.test.ts` › byte equality + zod-only |
| AC-47 | S7 | `eval-sensitivity.test.ts` › bad < baseline recall, modified differs |
| AC-48 | S11 | `eval-routes.it.test.ts` › runs with Docker, skipped without |
| AC-49 | S11 | `eval-seed-dataset.test.ts` › ≥ 8 / ≥ 2 / ≥ 5; browser check of the Evals tab |
| AC-50 | S7, S9, S15 | `eval-runs-service.test.ts` › single-case freeze, case count 1; `CaseList.test.tsx` › Run case |
| AC-51 | S15 | `EvalCaseModal.test.tsx` › dirty → disabled with tooltip |
| AC-52 | S7, S14 | `eval-dashboard-service.test.ts` › exclusions; `RunsTable.test.tsx` › "single case · name" |
| AC-53 | S15 | `EvalCaseModal.test.tsx` › last-run area; `CaseList.test.tsx` |
| AC-54 | S7 | `eval-runs-service.test.ts` › full and single-case both start |
| AC-55 | S2, S7, S8 | `eval-runs-service.test.ts` › same case conflict, different cases allowed; `eval-repository.it.test.ts` |
| AC-56 | S15 | `EvalCaseModal.test.tsx` › run starts after save with toggle on |
| AC-57 | S15 | `EvalCaseModal.test.tsx` › invalid / rejected save → no run |
| AC-58 | S15 | `EvalCaseModal.test.tsx` › 409 → message, save kept |
| AC-59 | S15 | `EvalCaseModal.test.tsx` › default off, remembered, status unchanged |
| AC-60 | S3, S7, S13 | `eval-regression.test.ts` › thresholds; `RegressionBanner.test.tsx` › content + Compare |
| AC-61 | S3, S13 | `RegressionBanner.test.tsx` › improved metrics |
| AC-62 | S3, S13 | `eval-regression.test.ts` › null / no comparable → no banner |
| AC-63 | S3, S7, S13, S14 | `TrendChart.test.tsx` › one point per run oldest left; `OwnerEvalOverview.test.tsx` › window |
| AC-64 | S7, S13 | `TrendChart.test.tsx` › tooltip on hover and focus |
| AC-65 | S3, S13 | `TrendChart/helpers.test.ts` › segmentation; `TrendChart.test.tsx` › marker + warning |
| AC-66 | S3, S13 | `TrendChart/helpers.test.ts` › null gap |
| AC-67 | S13 | `TrendChart.test.tsx` › empty state + hint |
| AC-68 | S3, S7, S13 | `eval-trend.test.ts` › sparkline selection; `MetricCards.test.tsx` |
| AC-69 | S7, S14 | `eval-promote.test.ts` › not allowed when equal; `CompareModal.test.tsx` › Promote vs Current config |
| AC-70 | S4, S7, S10, S14 | `eval-agents-promote.test.ts` › vM+1 equal to run config; `eval-routes.it.test.ts` › promote |
| AC-71 | S4, S7 | `eval-agents-promote.test.ts` › other fields and history unchanged; `eval-promote.test.ts` › no eval writes |
| AC-72 | S7, S14 | `eval-promote.test.ts` › omitted / not rolled back; `PromoteDialog.test.tsx` |
| AC-73 | S3, S4, S7, S14 | `OwnerEvalOverview.test.tsx` › promoted label; `eval-fingerprints.test.ts` › same fingerprint after promote |
| AC-74 | S7, S10, S14 | `eval-promote.test.ts` › restorer called, host unchanged; `eval-routes.it.test.ts` |
| AC-75 | S16, S17 | skill `EvalsTab.test.tsx` › same sections; `OwnerDashboardView.test.tsx` › skill owner |
| AC-76 | S5, S6, S15 | `EvalCaseModal.test.tsx` › owner choice; `eval-cases-service.test.ts` › owner options |
| AC-77 | S7, S8, S17 | `eval-runs-service.test.ts` › default host; skill `EvalsTab.test.tsx` › picker |
| AC-78 | S7, S17 | `eval-runs-service.test.ts` › no host → error, no run |
| AC-79 | S7, S10 | `eval-run-executor.test.ts` › skill run engine input has one skill |
| AC-80 | S7, S16 | `eval-runs-service.test.ts` › run-all skips skills; `EvalDashboardView.test.tsx` › Skills section |
| AC-81 | S2, S3, S7, S8, S11 | `eval-repository.it.test.ts` › skill / agent delete removes cases and runs incl. a `running` one, writes then return false; `eval-run-executor.test.ts` › owner deleted before start / mid-run / before complete stops quietly (agent and skill runs); `eval-routes.it.test.ts` › DELETE skill / DELETE agent → run 404 |
| AC-82 | S3, S4, S7, S11 | `pnpm verify:l06` (regression, trend, runs-service, agents-promote, run-executor tests) |

## 6. Execution mode
**multi-agent — chosen by the user on 2026-12-09** (the planner's recommendation). Reason: size L,
server and client are independent after S1, and the client work splits into folders that share no files.
Nine implementer instances run the streams below in one working tree on branch `lab-06-homework`
(no worktrees, no per-stream branches).

| Stream | Steps | Agent | Packages / files owned | Depends on | Runs in parallel with |
|--------|-------|-------|------------------------|------------|-----------------------|
| W1 | S1, S2 | implementer | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `server/test/contracts.test.ts`, `server/src/db/schema/{eval,agents}.ts`, `server/src/db/migrations/**` | — | W2 |
| W2 | S3 | implementer | `server/src/modules/eval/domain/**`, `server/test/eval-{scoring,metrics,fingerprints,expectations,regression,trend,comparison,run-state}.test.ts` | — | W1 |
| W3 | S4, S5 | implementer | `server/src/modules/agents/{domain,application,infrastructure,http}/**`, `server/src/modules/reviews/{application/service.ts,domain/types.ts}`, `server/test/eval-{agents-promote,finding-source}.test.ts` | W1 | W4, W6 |
| W4 | S6, S7 | implementer | `server/src/modules/eval/application/**`, `server/test/eval-{cases-service,runs-service,run-executor,sensitivity,dashboard-service,promote}.test.ts` | W2 | W3, W6 |
| W5 | S8–S11 | implementer | `server/src/modules/eval/{infrastructure,http}/**`, `server/src/modules/eval/index.ts`, `server/src/modules/index.ts`, `server/src/platform/{errors,container}.ts`, `server/src/app.ts`, `server/src/modules/{agents,skills}/index.ts`, `server/package.json`, `server/src/db/seed-eval.ts`, `server/test/eval-{repository,routes}.it.test.ts`, `server/test/eval-{contracts-parity,seed-dataset}.test.ts` | W1, W3, W4 | W7, W8 |
| W6 | S12, S13 | implementer | `client/src/lib/hooks/eval*.ts(x)`, `client/src/lib/eval-format*.ts`, `client/src/components/eval/{MetricCards,Sparkline,RegressionBanner,TrendChart}/**`, `client/messages/en/eval.json` | W1 | W3, W4 |
| W7 | S14 | implementer | `client/src/components/eval/{RunsTable,CompareModal,PromoteDialog,OwnerEvalOverview}/**`, `client/messages/en/evalRuns.json` | W6 | W8, W5 |
| W8 | S15 | implementer | `client/src/components/eval/{EvalCaseModal,CaseList}/**`, `client/messages/en/evalCases.json` | W6 | W7, W5 |
| W9 | S16, S17 | implementer | `client/src/app/eval/**`, `client/src/vendor/ui/nav.ts`, `client/messages/en/{evalDashboard,agents,skills}.json`, `client/src/app/agents/[id]/_components/AgentEditor/**`, `client/src/app/skills/_components/SkillPanel/{SkillPanel.tsx,constants.ts,_components/EvalsTab/**}`, `client/src/app/repos/[repoId]/pulls/[number]/_components/{TurnIntoEvalAction/**,FindingCard/**,FindingsPanel/FindingsPanel.tsx,DiffTab/DiffTab.tsx}` | W7, W8 | W5 |

Join point: after ALL streams report DONE — the full Verification table runs once, here and nowhere earlier
(including `scripts/check-contracts.sh`, both typechecks, `test/architecture.test.ts`, `pnpm verify:l06`
and the Docker integration lane). A failure goes back to the implementer of the stream that owns the
failing file, then the full table runs again.
Then (/run-plan): architecture-reviewer with fix rounds, then plan-verifier; test-writer gap-fill only after the join point.

Notes for the run: no stream exceeds 4 steps; W5 (~21 files) and W9 (~30 files incl. tests) are the
largest — if W9 runs long, split it into W9a (S16) and W9b (S17), which share no files. Existing tests of
FindingCard / FindingsPanel / DiffTab / AgentEditor / SkillPanel live in W9's folders and must add the
new namespaces to their providers (C17).

## 7. Risks & open points
- **Q1** Execution mode — **closed 2026-12-09**: the user chose A) multi-agent (W1–W9, §6).
- **Q2** Spec approval and the AC-74 / AC-81 wording — **closed 2026-12-09**: spec approved after spec-creator added D10 (AC-74 keeps the existing "Restored from v<N>" note) and D11 (owner delete removes cases and runs incl. an active run; no `failed` survivor). The plan follows both (§3 "Owner deleted", "Executor when its run row is gone", C14).
- **R10** The spec folder `docs/features/eval-pipeline/` (spec, design, plan) is untracked in git, so the Status line cites no spec sha. Not blocking; the user commits it when they choose (this run does not commit).
- **R1** Agents/skills factories move service construction to the container (S10). Any test that builds those services through the factory keeps working (routes are unchanged), but a missed `new AgentsService` elsewhere would duplicate instances — mitigation: grep `new AgentsService\|new SkillsService` at the join point; only `container.ts` may match.
- **R2** server CLAUDE.md says `server/package.json` is `skip-worktree` (a local variant differs), yet `git ls-files -v` shows the flag unset (`H`) on this checkout. If the flag is set on the machine that commits, git hides the new `verify:l06` / `db:seed:eval` scripts and a commit drops them. Mitigation: after S11 run `git ls-files -v server/package.json` and `git diff server/package.json`; the diff must show only the two script lines. If it shows more (local variant) or nothing (flag set), the user decides how to commit; without the committed script, `pnpm verify:l06` works locally only.
- **R3** Expand migration adds NOT NULL columns without defaults to `eval_cases` / `eval_runs`; it fails on a dev DB that somehow has legacy eval rows. Mitigation: S2 header comment + a pre-check `select count(*)` in the throwaway run; if non-zero, the user deletes the legacy rows (they have no UI).
- **R4** In-process execution: a server restart kills active eval runs (AC-23 handles the status), and a long run blocks nothing but uses provider rate limits; parallel single-case runs (D9: no cap) could hit provider limits — accepted by the spec.
- **R5** jsdom has no layout: the SVG chart is tested through its pure geometry helpers and DOM focus/hover events; visual fidelity to screen 03 is a browser check at the join point.
- **R6** AC-4 "files cited in the finding's evidence": evidence is never persisted (`findings` has no evidence column; DTO sets `evidence: null`), so captures contain only the finding's file. If multi-file capture matters, a separate spec must add evidence persistence to reviews.
- **R7** Real-model sensitivity (A8, video) depends on a provider key and model quality (root INSIGHTS 2026-11-25, 2026-12-05); the hermetic AC-47 test is the gate, the live run is a demo.
- **R8** The seeded agent / PRs (P1) give eval cases with synthetic diffs; the "Turn into eval case" flow on seeded PRs shows "Cannot capture diff" because seeded PRs have no patches — use fojor/crm #2 for the browser check.
- **R9** `contracts.test.ts` and the dead `client/messages/en/eval.json` keys are rewritten; nothing else references the legacy eval contracts (grep of `server/src`, `client/src`, `reviewer-core/src`, `mcp/src`, `e2e`) — mitigation: client typecheck at the join point.
- Not in this plan: requirements (spec-creator) · architecture and security review (separate agents) · README "API map" / "UI route map" updates and the implementation record (doc-writer) · `PluginEvalCase` (plugins export, L08) · the Claude Code skill-eval harness and git-push hard gate (spec Non-goal) · committing / opening a PR (user decision; pr-self-review gate).

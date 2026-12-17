# Multi-Agent Review — implementation plan

Status: in progress (S1–S14 done) · Execution: multi-agent (user's choice, 2026-12-15) · Spec: docs/features/multi-agent-review/spec.md (Spec ID multi-agent-review, approved 2026-12-15, untracked — no commit yet) · Size: L (new DB link + snapshot columns, a new run-start use case with parallel execution, deterministic grouping, 3 new routes; 2 new client pages, a rewritten picker, 2 promoted shared components; ~70 files) · Packages: server, client (+ vendor/shared in both copies; reviewer-core not touched) · Branch: multi-agents-review · Base commit: d502e70 · Date: 2026-12-15

## 1. Plannability check

| ID | Requirement (short quote) | Verdict | Evidence / note |
|----|---------------------------|---------|-----------------|
| AC1 | Run Review menu: "PICK AGENTS TO RUN", checkbox per agent + estimated time, Clear, Run multi-agent review (N), Configure agents… | plannable | `RunReviewDropdown.tsx:54-82` today; vendor `Dropdown` closes on item click (`kit/Dropdown.tsx:12-15`), so the picker needs its own popover (§3) |
| AC2 | Run button disabled while no agent ticked / no PR selected | plannable | |
| AC3 | "Clear" unticks every agent | plannable | |
| AC4 | One agent run per ticked agent, all in one new multi-agent run | plannable | `service.ts:112-147` creates runs per target; new start use case (S5) |
| AC5 | Enabled agents ticked by default, disabled ones unticked with "disabled" | plannable | |
| AC6 | Sidebar "Multi-Agent Review" → "Run a Multi-Agent Review" page, steps 1 and 2 | plannable | `vendor/ui/nav.ts:21-39` (vendored change, client INSIGHTS 2026-11-26); `app-shell/helpers.ts:28` already maps `/multi-agent` |
| AC7 | Empty state "Pick a pull request first" | plannable | |
| AC8 | Agent cards: checkbox, name, description, est. time + cost, "Select all" | plannable | |
| AC9 | Estimate = averages over the agent's last 10 completed runs, any PR | plannable | "completed" read as status `done` (§3) |
| AC10 | "no estimate" when no completed run / no known cost | plannable | |
| AC11 | Total "≈ <time> · $<cost> · parallel fan-out" (max time, sum cost) | plannable | |
| AC12 | Open the results page after start; address survives reload | plannable | |
| AC13 | Diff + intent prepared once per multi-agent run | plannable | REUSE `run-executor.ts:71-83` |
| AC14 | One failure/cancel does not stop the others | plannable | REUSE `run-executor.ts:85-112`; must hold after the switch to parallel |
| AC15 | Agent runs run at the same time (≤ longest + 5 s) | plannable | conflicts with today's sequential loop `run-executor.ts:85` — resolved by the spec (OQ1, BUILD) |
| AC16 | Multi-agent run records PR, start, agent runs; survives reload/restart | plannable | `db/schema/runs.ts:74-83` table exists with no link from `agent_runs` → add FK column (S2) |
| AC17 | Status text Running/Done/Failed/Cancelled with details, live | plannable | reaper sets no error (`run.repo.ts:105-112`) → reason added (§3) |
| AC18 | "View trace" opens the existing trace drawer, Live log while running | plannable | `RunTraceDrawer.tsx:36-46` (`running` → log tab) |
| AC19 | Trace shows tokens, cost, grounding drops | plannable | REUSE; parallelism must keep per-run logs separate (S5 test) |
| AC20 | Group findings of different agents: same file + overlapping lines + same category | plannable | eval's matcher `eval/domain/scoring.ts:10-40` cannot be imported across modules (§3, P2) |
| AC21 | Grouped finding names every agent; each original openable unchanged | plannable | |
| AC22 | Attribution (agent, agent run, multi-agent run) kept and readable | plannable | `reviews.agent_id`/`run_id` exist; `agent_runs.multi_agent_run_id` added (S2) |
| AC23 | "Also found by <names>" in Columns and Tabs | plannable | |
| AC24 | "WHERE AGENTS DISAGREE": one row per issue, per-agent verdict | plannable | verdict of a still-running agent is not stated → assumption (§3, §7 R4) |
| AC25 | "Show only conflicts" filter | plannable | |
| AC26 | < 2 Done → "Needs at least two finished agents to compare" | plannable | |
| AC27 | Columns mode content | plannable | |
| AC28 | Tabs mode content | plannable | |
| AC29 | Expanded finding: category, confidence, explanation, fix, Accept/Dismiss/Turn into eval case; no Learn/Reply | plannable | REUSE `FindingCard.tsx:86-123` (already has exactly these actions) |
| AC30 | Header: PR number + title, "<N> agents · parallel · <time> total · $<cost>" (+ "partial") | plannable | wall-clock needs a completion timestamp (§3) |
| AC31 | No agents → "No agents yet — create one" | plannable | REUSE text of `RunReviewDropdown.tsx:61` |
| AC32 | Pairing rule: most shared lines, then nearest start; ≤ 1 group per finding | plannable | |
| AC33 | "All findings" tab before agent tabs | plannable | |
| AC34 | Accept/Dismiss on a grouped finding recorded on every original | plannable | `findings.ts:11-34` (single finding today) |
| AC35 | Agent name as at run start; "(deleted)" after deletion | plannable | `agent_runs.agent_id` is `set null` on delete (`runs.ts:14`) → snapshot column (S2) |
| AC36 | Run button disabled while starting | plannable | |
| AC37 | Second run on a PR with one in progress refused with message + link | plannable | needs an atomic check (§3) |
| AC38 | Long names truncated, full name on hover and keyboard focus | plannable | native `title` does not show on focus → small shared component (S8) |
| AC39 | Columns scroll horizontally | plannable | |
| AC40 | "Open multi-agent results" link on grouped runs in PR run history | plannable | `RunHistory.tsx:150-233` |
| NFR1 | Status change visible ≤ 2 s | plannable | PR page polls every 4 s (`lib/hooks/reviews.ts:78,95`) → results page uses the live run events over SSE (P6, §3) |
| NFR2 | Grouping / disagreements: zero model calls | plannable | pure domain policy, no LLM port in its deps |
| NFR3 | Same model calls per agent as a single-agent run | plannable | executor unchanged per agent |
| NFR4 | Measure 1 vs 3 agents, record numbers | plannable | manual step after the join point (S15) |
| NFR5 | Text + color; keyboard operable controls with focus + name | plannable | keyboard checks are a browser check (client INSIGHTS 2026-12-04) |
| NFR6 | Status changes announced to screen readers | plannable | `role="status"` live region |
| NFR7 | PR page history, statuses, merged warning, cancel, Compose review unchanged | plannable | |
| NFR8 | All new text from message files (en) | plannable | |
| NFR9 | No API key / secret on results page, trace, logs | plannable | |
| UT1 | Finding text rendered inert | plannable | REUSE `Markdown` via `FindingCard`; plain text in columns |
| UT2 | PR title plain, truncated > 200 chars, full on hover | plannable | |
| UT3 | Finding path not linked outside the PR | plannable | results page renders paths as plain text (§3) |
| UT4 | Trace/log shown as plain text | plannable | REUSE drawer |
| UT5 | No agent sees another agent's output; grouping only from saved findings | plannable | |

No item needs a spec change.

## 2. Recommendations

| ID | Recommendation | ACs | Why | Impact / cost | Decision |
|----|----------------|-----|-----|---------------|----------|
| P1 | Build the feature inside the `reviews` module (sub-folder `domain/multi-agent/`, like `domain/smart-diff/`) instead of a new `multi-agent` module | AC4, AC16, AC20, AC34 | Start, executor, accept/dismiss and `agent_runs` all live in `reviews`; a new module would need ports back into `reviews` for each of them | Fewer files and no cross-module port; `reviews` grows by ~6 files | adopted (S3–S6) |
| P2 | Copy the 3 location helpers (`normalizePath`, `overlapLength`, ordering) into `reviews/domain/multi-agent/policies.ts` rather than moving eval's into reviewer-core | AC20, AC32 | `no-cross-module-imports` forbids importing `eval/domain/scoring.ts`; moving it touches eval + reviewer-core for ~20 lines | Small duplication, with a comment pointing at `eval/domain/scoring.ts`; no reviewer-core/server-typecheck coupling | adopted (S3); alternative "move to reviewer-core" rejected (brief: reviewer-core only if needed) |
| P3 | Promote `FindingCard` (+ its `TurnIntoEvalAction`) and `RunTraceDrawer` to `client/src/components/` as-is (they keep their own `prReview` / `runs` / `evalCases` namespaces) | AC18, AC29 | A second route (results page) now uses them; the skill forbids importing another route's `_components` | Mechanical move + import updates in 3 PR-page files; a "text as props" rewrite is an unrequested refactor (skill legacy policy) — results-page tests must wrap those namespaces | adopted (S8) |
| P4 | Make the results page poll the run detail every 1.5 s while any agent runs (DB-backed, the same source the PR page polls) instead of opening one SSE stream per agent | AC17, NFR1 | Meets 2 s with one request; SSE per agent would add N connections and the toast-per-error side effect of `useRunEvents`; the Live log still uses SSE through the reused drawer | One query, no new server push mechanism | **rejected** by the user (2026-12-15) in favour of SSE from each agent run's live events → P6 |
| P5 | Keep the unused A5 placeholder contracts in `contracts/observability.ts` (`MultiAgentRun`, `AgentColumn`, `Conflict`) and add a new `contracts/multi-agent.ts` with distinct names | AC16–AC33 | The placeholder shapes do not fit the spec (no cancelled status, `ignored` verdict, no groups); replacing them is a rename risk for nothing | Two shapes with similar names; flagged in §7 R6 for a later cleanup | adopted (S1) |
| P6 | Live statuses from the existing per-run live events (RunBus `onDone` of each agent run — the signal that ends `/runs/:id/events`), delivered to the results page over **one multiplexed SSE stream per multi-agent run** `GET /multi-agent-runs/:id/events` (event `run_done {run_id}`), each event followed by a refetch of the run detail | AC17, NFR1, NFR6, E7, E17 | User chose SSE per run over polling. One browser `EventSource` per agent run does not scale: the API origin `127.0.0.1:3001` is plain HTTP/1.1 (Fastify default, no HTTP/2), browsers allow ~6 connections per origin, and 10+ agents (E17) would hold every slot — the detail refetch, the accept/dismiss POSTs and the trace drawer's own Live-log stream would queue behind them. A per-run cap with a queue could leave a finished agent unseen while all slots wait on slow agents (> 2 s). Multiplexing on the server is cheap: the route subscribes `runEvents.onDone(runId)` for every member still `running` in the DB (same bridge pattern as `/runs/:id/events`, `routes.ts:65-109`), so it reuses each agent run's live events with one connection whatever N is | ~1 route + 1 use-case read + 1 client hook; the run trace drawer keeps its own per-run SSE (AC18), so the page uses at most 2 streams | adopted (S5, S6, S7, S13) |
| P7 | Run the agents of **every** launch in parallel (multi-agent, legacy "all", single-agent MCP path) — no separate sequential path | AC15 | One executor, one behaviour; the user confirmed "parallel everywhere" (2026-12-15) | Rate-limit exposure tracked in R1 | adopted (S5) |

## 3. Decisions (how)

| Topic | Decision |
|-------|----------|
| Run ↔ multi-agent link | New nullable column `agent_runs.multi_agent_run_id uuid → multi_agent_runs.id ON DELETE SET NULL` + index. Agent runs started by `POST /pulls/:id/review` keep it null (E15). |
| Agent name snapshot (AC35) | New nullable column `agent_runs.agent_name text`, written by every `createAgentRun` (single and multi); migration backfills existing rows from `agents.name`. "Deleted" = the run's `agent_id` is null and `agent_name` is not (FK is `set null`). The API returns `agent_name` (snapshot, fallback current name) and `agent_deleted: boolean`; the client appends the "(deleted)" text. |
| Wall-clock time (AC30, NFR4) | New nullable column `multi_agent_runs.completed_at timestamptz`, set by the executor after every agent run of the multi-agent run settled. `total_duration_ms = completed_at − ran_at`. While running, the header shows the elapsed time since `ran_at` (client clock, 1 s tick). A run whose process died (E7) has `completed_at` null and no running agents → `total_duration_ms` null → the header shows the "unknown" text (assumed — the spec gives no time for an interrupted run). |
| Parallel execution (AC15) | `ReviewRunExecutor.executeRuns` replaces the `for … await` loop (`run-executor.ts:85`) with `Promise.allSettled(jobs.map(runJob))`; per-job try/catch and logging stay. Applies to every caller (single-agent and legacy "all" too); no concurrency cap (assumed — 10+ agents is the spec's upper case, E17). |
| Start use case + AC37 atomicity | `POST /pulls/:id/multi-agent-runs {agent_ids}` → `ReviewService.startMultiAgentRun`. Agents resolved with `AgentsReader.getById` (disabled agents allowed — they can be ticked), unknown id → `RunAgentNotFound`, empty / duplicate ids → `InvalidRunRequest` (Zod `min(1)` + dedupe). Repository method `createMultiAgentRunUnlessActive` runs in one `db.transaction`: `pg_advisory_xact_lock(hashtext(pr_id))`, look for a multi-agent run of the PR with an agent run in `running`; if found return `{ kind: 'active', id }`, else insert the multi-agent run + one `agent_runs` row per agent (status `running`, `agent_name`, `multi_agent_run_id`) and return `{ kind: 'created', id, runs }`. The service throws `MultiAgentRunActive` (code `multi_agent_run_active`, details `{ multi_agent_run_id }`, HTTP 409) on `active` (assumed — the lock makes double-clicks and two tabs safe; the "one active per PR" invariant must be atomic, so it lives in this single repository write). |
| "In progress" (AC37) | A multi-agent run is in progress while at least one of its agent runs has status `running`. Legacy single-agent runs on the PR do not block. |
| Estimates (AC9–AC11) | `GET /agent-estimates` → per agent of the workspace: the last 10 `agent_runs` with `status='done'` and non-null `duration_ms` (any PR, any source), `avg_duration_ms` = mean of them, `avg_cost_usd` = mean of the non-null `cost_usd` among those 10 (null if none), `sample_size`. Agent with no done run → absent from the list → client shows "no estimate". Total time = max of known times; total cost = sum of known costs; a total with no known part shows "no estimate" (assumed). |
| Grouping (AC20, AC32, E12, E13) | Pure `groupFindings(agentRuns)` in `reviews/domain/multi-agent/policies.ts`: candidate pairs = findings of **different** agent runs with equal normalised path, equal category and overlap > 0; sorted by overlap desc, start-line distance asc, then (agent order, finding order) for determinism; greedy union where a union is skipped if the merged group would hold two findings of the same agent run, or if either finding already paired with another finding of that same other agent. Each finding ends in at most one group. A chain A1–B1–C1 forms one group of three even if A1 and C1 do not overlap (assumed). Only `done` agent runs' findings take part. |
| Issue rows (AC24, AC33) | Issue = a group or an ungrouped finding. Lead finding = highest severity (CRITICAL > WARNING > SUGGESTION), tie → earliest agent order; the row shows the lead's file, start line, title and severity. Verdict per agent run of the multi-agent run: its finding's severity in the issue; `did_not_flag` if Done without one; `failed` / `cancelled` from its status; `running` while it runs (assumed — rendered with the AC17 text "Running"; see §7 R4). Issues are sorted by file then line. |
| Conflict (AC25) | `conflict = true` when among Done agents at least one flagged and one did not, or flagged severities differ. `comparable = (done count ≥ 2)` drives AC26. Computed server-side in the detail read, never stored (NFR2). |
| Accept / Dismiss on a group (AC34, E21, E22) | `actOnFinding` keeps its workspace check, then: if the finding's review belongs to an agent run with a `multi_agent_run_id`, load that run's findings, compute groups, and apply the same timestamp to the finding **and its group siblings** in one `UPDATE … WHERE id IN (…)` (`setFindingsAccepted/Dismissed(ids, at)`). Applies from any view — the finding is the same row on the PR page (E22). Response stays `{ finding }` of the clicked one. |
| Detail read | `GET /multi-agent-runs/:id` (workspace-scoped through the PR) returns header data, one entry per agent run in creation order (with its review summary/score and full `FindingRecord`s), the issues with verdicts and `group` membership, `comparable`, totals and `cost_partial`. 404 `multi_agent_run_not_found`. |
| Reaped runs (E7, AC17) | `reapStaleRunningRuns` also sets `error = COALESCE(error, 'Interrupted: the server restarted while this run was in progress')`, so a Failed column always has a reason. Status logic unchanged (NFR7). |
| Live status (AC17, NFR1, NFR6) | P6. Server: `GET /multi-agent-runs/:id/events` (SSE, `rateLimit: false`). The route calls one use case `service.multiAgentLiveRunIds(workspaceId, id)` (404 if not in the workspace) → `{ running: string[], settled: string[] }` read from the DB; it yields `run_done {run_id}` at once for every settled member, subscribes `runEvents.onDone(runId)` for every running one (a run completed between the DB read and the subscribe fires immediately — `RunBus.onDone` checks its `completed` set, `platform/sse.ts:90-96`), yields `run_done` as each fires, and ends the stream when all have fired; `finally` unsubscribes every listener. Ordering guarantee: `runBus.complete(runId)` is called after `completeAgentRun` + `saveRunTrace` (`run-agent.ts:186-214`, `:224-240`, executor `failAll`), so a refetch triggered by `run_done` always reads the terminal status. Client: `useMultiAgentLiveStatus(runId, detail)` opens ONE `EventSource` while the detail has a `running` member; on each `run_done` → `invalidateQueries(detail)`; when the stream ends or errors → close, invalidate once more, and if a member is still `running` reopen after 1 s (max 3 reopens per mount, then stay on the last data; a server restart (E7) leaves no live run, so the reaped members come back as `run_done` from the DB read and the loop ends). No `refetchInterval`. The run-done event payload is parsed by a local type guard (no runtime import from `@devdigest/shared`, C2). The trace drawer keeps its own `/runs/:id/events` stream (AC18). |
| Connection budget | At most 2 SSE connections per results page (the multiplexed status stream + an open trace drawer), independent of N (E17). Recorded because HTTP/1.1 allows ~6 connections per origin and all API calls share `127.0.0.1:3001`. |
| Run history link (AC40) | `RunSummary` gains `multi_agent_run_id` (nullish); `RunHistory` renders a link "Open multi-agent results" to `/repos/<repoId>/multi-agent/<id>` when present. |
| Routes (client) | Configure page `/repos/[repoId]/multi-agent` (PR selector lists the active repo's PRs via `usePulls`); results `/repos/[repoId]/multi-agent/[runId]`, view state in the URL: `?view=columns|tabs` (default columns), `?tab=all|<runId>` (default `all`). Sidebar item `{ key: "multi-agent", label: "Multi-Agent Review", icon: "Users", href: "/repos/:repoId/multi-agent" }` in a new `GLOBAL` section (design). |
| Picker popover (AC1) | Route-local `AgentPicker` popover inside `RunReviewDropdown` (outside-click + Escape close, stays open while ticking); the vendored `Dropdown` is not changed. The merged/closed warning row stays on top (E3, NFR7). After a successful start: `onRunsStarted` as before, then `router.push(results)`. |
| PR title (UT2) | `truncateTitle(title, 200)` in `lib/multi-agent.ts`; rendered as text with `title` = full title. |
| Paths (UT3) | The results page renders `file:line` as plain text and passes no `repoFullName` to `FindingCard`, so no link is built from a model-supplied path. |
| Truncated names (AC38) | Shared `components/truncated-name/TruncatedName.tsx`: ellipsis span with `title`, `tabIndex=0` and a focus-visible tooltip (`role="tooltip"`, `aria-describedby`) only when the text overflows (`scrollWidth > clientWidth`). Presentational, no i18n. |
| i18n | New namespace `client/messages/en/multiAgent.json` for the configure + results pages; PR-page picker and history strings go to `prReview.json` (`runReview.*`, `timeline.openMultiAgent`). Existing legacy `runs.json` `page.*` placeholders are left untouched. |
| Failure ACs on first run | AC10/AC26/AC37 show their texts without any earlier record: no estimate row → "no estimate"; a run with 0–1 Done → AC26 text; AC37 needs an active run by definition. Nothing is stored for these states. |

## 4. Design

```
PR page RunReviewDropdown ─┐                         Configure page (/repos/:repoId/multi-agent)
  (AgentPicker, S10)       │  useStartMultiAgentRun  │  ConfigureRunView (S12)
                           └──► POST /pulls/:id/multi-agent-runs ──► routes.ts → ReviewService.startMultiAgentRun
                                   409 multi_agent_run_active            │ repo.createMultiAgentRunUnlessActive (1 tx, advisory lock)
                                                                         └ void executor.executeRuns(…, { multiAgentRunId })
                                                                              diff + intent once → Promise.allSettled(runOneAgent × N)
                                                                              → repo.completeMultiAgentRun(id)
Results page (/repos/:repoId/multi-agent/:runId)  useMultiAgentRun + useMultiAgentLiveStatus
  MultiAgentResultsView ──► GET /multi-agent-runs/:id ──► ReviewService.multiAgentRun
                        ──► GET /multi-agent-runs/:id/events (1 SSE) ──► multiAgentLiveRunIds (DB) + RunBus.onDone × running members
                              "run_done {run_id}" ──► invalidate detail ──► refetch (terminal status already persisted)
     ResultsHeader · AgentColumns | AgentTabs(All findings + per agent) · DisagreementBlock · StatusAnnouncer
     FindingCard (components/finding-card) ──► POST /findings/:id/(accept|dismiss) ──► actOnFinding (+ group siblings)
     View trace ──► RunTraceDrawer (components/run-trace-drawer) ──► /runs/:id/(events|trace)
Estimates: AgentPicker + ConfigureRunView ──► GET /agent-estimates ──► ReviewService.agentEstimates
```

Grouping, verdicts, conflicts, totals and estimates are pure functions in `reviews/domain/multi-agent/policies.ts`
(no I/O, no model), called by application use cases after the repository loads rows. Alternatives rejected: a
separate `multi-agent` module (P1); grouping on the client (AC34 needs the groups on the server); storing groups
(they would go stale on delete and are cheap to recompute).

### API and contracts

| Interface | Kind | Shape (fields, errors) | Producer → consumer | Covers |
|-----------|------|------------------------|---------------------|--------|
| `POST /pulls/:id/multi-agent-runs` | route + Zod `MultiAgentRunRequest` / `MultiAgentRunStarted` | body `{ agent_ids: string[] (uuid, min 1, max 50) }` → 200 `{ id, pr_id, runs: ReviewRunTarget[] }`; 404 `pull_not_found` / `agent_not_found`; 409 `multi_agent_run_active` `details: { multi_agent_run_id }`; 422 validation; rate limit 10/min | server → client | AC4, AC12, AC16, AC36, AC37 |
| `GET /multi-agent-runs/:id` | route + Zod `MultiAgentRunDetail` | `{ id, pr_id, pr_number, pr_title, ran_at, completed_at\|null, total_duration_ms\|null, total_cost_usd\|null, cost_partial, comparable, agents: MultiAgentAgentRun[], issues: MultiAgentIssue[] }`; `MultiAgentAgentRun = { run_id, agent_id\|null, agent_name, agent_deleted, status: 'running'\|'done'\|'failed'\|'cancelled', error\|null, score\|null, summary\|null, duration_ms\|null, cost_usd\|null, findings_count\|null, findings: FindingRecord[] }`; `MultiAgentIssue = { key, file, line, title, severity, finding_ids: string[], run_ids: string[], conflict, verdicts: { run_id, verdict: Severity\|'did_not_flag'\|'failed'\|'cancelled'\|'running' }[] }`; 404 `multi_agent_run_not_found` | server → client | AC16, AC17, AC20–AC28, AC30, AC32, AC33, AC35 |
| `GET /multi-agent-runs/:id/events` | SSE route + Zod `MultiAgentRunDoneEvent` | `event: run_done`, `id: <seq>`, `data: { run_id }` — one per agent run of the multi-agent run (immediately for settled ones, on `RunBus.onDone` for running ones); stream ends after the last; 404 `multi_agent_run_not_found` before the stream opens; `rateLimit: false` | server → client | AC17, NFR1, NFR6, E7, E17 |
| `GET /agent-estimates` | route + Zod `AgentEstimate[]` | `{ agent_id, avg_duration_ms\|null, avg_cost_usd\|null, sample_size }[]` | server → client | AC1, AC8–AC11 |
| `RunSummary.multi_agent_run_id` | Zod contract field (nullish) | added to `contracts/trace.ts` | server → client, mcp (additive) | AC40, AC22 |
| `ReviewRecord.multi_agent_run_id`, `ReviewRecord.agent_deleted` | Zod contract fields (nullish) | `agent_name` now = run-time snapshot | server → client | AC22, AC35 |
| `POST /findings/:id/(accept\|dismiss)` | existing route, changed behaviour | same shape; also stamps group siblings | server → client | AC34 |
| Error code `multi_agent_run_active` → 409, `multi_agent_run_not_found` → 404 | `platform/errors.ts` `DOMAIN_STATUS` | `{ error: { code, message, details } }` | server → client | AC37 |

### Impact map

| Package | Ring / folder | File | New / Changed | Skills (implementer set) | Step | ACs | Stream |
|---------|---------------|------|---------------|--------------------------|------|-----|--------|
| server | vendor/shared | `server/src/vendor/shared/contracts/multi-agent.ts` | New | zod, typescript-expert | S1 | AC4, AC16–AC33 | W1 |
| server | vendor/shared | `server/src/vendor/shared/contracts/trace.ts`, `contracts/review-api.ts`, `index.ts` | Changed | zod, typescript-expert | S1 | AC22, AC35, AC40 | W1 |
| client | vendor/shared | `client/src/vendor/shared/**` (byte copy of the 4 files) | Changed | zod | S1 | same | W1 |
| server | db | `server/src/db/schema/runs.ts` | Changed | drizzle-orm-patterns, postgresql-table-design, onion-architecture, typescript-expert | S2 | AC16, AC22, AC30, AC35 | W2 |
| server | db | `server/src/db/migrations/0022_*.sql` + `meta/0022_snapshot.json`, `meta/_journal.json` | New / Changed (generated) | postgresql-table-design, drizzle-orm-patterns | S2 | AC16, AC35 | W2 |
| server | domain | `server/src/modules/reviews/domain/multi-agent/types.ts`, `policies.ts` | New | onion-architecture, typescript-expert | S3 | AC9–AC11, AC20, AC24–AC26, AC30, AC32 | W2 |
| server | domain | `server/src/modules/reviews/domain/{types,ports,errors}.ts` | Changed | onion-architecture, typescript-expert | S3 | AC4, AC37 | W2 |
| server | infrastructure | `server/src/modules/reviews/infrastructure/queries/multi-agent.repo.ts` | New | drizzle-orm-patterns, onion-architecture, typescript-expert | S4 | AC9, AC16, AC37 | W2 |
| server | infrastructure | `infrastructure/queries/run.repo.ts`, `queries/review.repo.ts`, `review.repository.ts` | Changed | drizzle-orm-patterns, onion-architecture, typescript-expert | S4 | AC17, AC22, AC34, AC35, AC40 | W2 |
| server | application | `application/multi-agent.ts` (new), `service.ts`, `run-executor.ts`, `findings.ts`, `helpers.ts` | New / Changed | onion-architecture, typescript-expert | S5 | AC4, AC13–AC15, AC34, AC37 | W2 |
| server | platform | `server/src/platform/errors.ts` | Changed | onion-architecture, fastify-best-practices, typescript-expert | S6 | AC37 | W2 |
| server | http | `http/routes.ts` (incl. the multiplexed SSE route), `http/schemas.ts`, `http/presenter.ts` | Changed | fastify-best-practices, onion-architecture, zod, typescript-expert | S6 | AC4, AC9, AC16–AC33, NFR1 | W2 |
| server | docs | `server/README.md` (API map) | Changed | — | S6 | AC4 | W2 |
| server | test | `test/multi-agent-policies.test.ts`, `test/reviews-multi-agent.test.ts`, `test/run-executor-parallel.test.ts`, `test/multi-agent.it.test.ts`, `test/reviews-service.test.ts` | New / Changed | typescript-expert | S3–S6 | see steps | W2 |
| client | lib | `client/src/lib/multi-agent.ts` + `multi-agent.test.ts` | New | frontend-ui-architecture, typescript-expert | S7 | AC5, AC10, AC11, AC12, AC37, UT2 | W3 |
| client | lib/hooks | `client/src/lib/hooks/multi-agent.ts` (incl. `useMultiAgentLiveStatus` SSE hook + `parse-run-done-event` guard) + `multi-agent.test.tsx`, `multi-agent-live.test.tsx` | New | frontend-ui-architecture, react-best-practices, typescript-expert, react-testing-library | S7 | AC4, AC9, AC17, AC34, NFR1, NFR6 | W3 |
| client | components | `client/src/components/finding-card/**` (moved from PR `_components/FindingCard` + `TurnIntoEvalAction`), `components/run-trace-drawer/**` (moved from PR `_components/RunTraceDrawer`), `components/truncated-name/**` (new) | New (moves) | frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert | S8 | AC18, AC23, AC29, AC38, UT1, UT4 | W3 |
| client | app (PR route) | `…/pulls/[number]/_components/{FindingsPanel,DiffTab,PrDetailView}/*.tsx` (import paths only) | Changed | frontend-ui-architecture | S8 | AC18, AC29 | W3 |
| client | messages / vendor nav | `client/messages/en/multiAgent.json` (new), `client/messages/en/prReview.json`, `client/src/vendor/ui/nav.ts` | New / Changed | next-best-practices, frontend-ui-architecture | S9 | AC6, NFR8 | W3 |
| client | app (PR route) | `…/_components/RunReviewDropdown/**` (+ `_components/AgentPicker/`) | Changed / New | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S10 | AC1–AC5, AC10, AC12, AC31, AC36–AC38 | W4 |
| client | app (PR route) | `…/_components/RunHistory/RunHistory.tsx` + test, `FindingsTab/FindingsTab.tsx`, `ReviewRunAccordion/ReviewRunAccordion.tsx` | Changed | frontend-ui-architecture, react-best-practices, react-testing-library | S11 | AC35, AC40 | W4 |
| client | app (configure route) | `client/src/app/repos/[repoId]/multi-agent/page.tsx`, `_components/ConfigureRunView/**` | New | frontend-ui-architecture, next-best-practices, react-best-practices, react-testing-library, typescript-expert | S12 | AC2, AC5–AC8, AC10–AC12, AC31, AC36–AC38 | W5 |
| client | app (results route) | `client/src/app/repos/[repoId]/multi-agent/[runId]/page.tsx`, `_components/{MultiAgentResultsView,ResultsHeader,AgentColumns,AgentTabs}/**` | New | same as S12 | S13 | AC12, AC17, AC18, AC21, AC23, AC27–AC30, AC33–AC35, AC38, AC39 | W5 |
| client | app (results route) | `_components/{DisagreementBlock,StatusAnnouncer}/**` | New | same as S12 | S14 | AC24–AC26, NFR5, NFR6 | W5 |
| client | docs | `client/README.md` (UI route map) | Changed | — | S12 | AC6 | W5 |
| docs | feature folder | `docs/features/multi-agent-review/run.md` (measurement section, written by the main session) | New | — | S15 | NFR4, AC15 | join |

### Constraints

- **C1** Onion rings: Drizzle only in `infrastructure/` and `src/db`; domain pure (no Zod at runtime, no I/O); application takes narrow deps, never `Container`; route = parse → context → one use-case call → presenter; no import from `modules/eval/**` into `reviews` — source: skill `onion-architecture`, `server/.dependency-cruiser.cjs` (baseline must stay empty).
- **C2** Contracts: edit `server/src/vendor/shared` first, copy byte-identical to `client/src/vendor/shared`; the new `contracts/multi-agent.ts` may import `./findings.js` / `./review-api.js` only because the client imports it **type-only** — source: root CLAUDE.md, root INSIGHTS 2026-12-04 (runtime-import gate), client INSIGHTS 2026-11-20 (value import 500s Next).
- **C3** Migration is add-only (3 nullable columns + 1 index + backfill), so `pnpm db:generate` never prompts; hand-append the backfill `UPDATE` to the generated SQL; never `docker compose down -v` — source: server INSIGHTS 2026-11-26, root CLAUDE.md "Do not touch".
- **C4** New error codes go into `DOMAIN_STATUS` (unmapped → 400); error body `{ error: { code, message, details } }` — source: server INSIGHTS 2026-11-26.
- **C5** Every fire-and-forget promise gets a `.catch` that logs (executor start, `completeMultiAgentRun`) — source: server INSIGHTS 2026-11-20 (JobRunner unhandled rejection).
- **C6** `completeAgentRun` is written before `saveRunTrace`; tests that read a trace poll the trace endpoint — source: server INSIGHTS 2026-11-25.
- **C7** Tests hermetic: `MockLLMProvider`/`MockGitClient` with an explicit `{ diff }`; DB tests named `*.it.test.ts`; under OrbStack run with `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true` — source: server CLAUDE.md, server INSIGHTS 2026-12-09, 2026-11-25.
- **C8** Server body: a POST with no payload reaches Zod as `null` — the new body schema has a required field, so 422 on missing body is correct; do not copy the `.nullish()` transform — source: server INSIGHTS 2026-11-25.
- **C9** Do not touch `platform/local-only.ts`, `platform/grounding.ts`, `platform/prompt.ts`, reviewer agent prompts, the Compose review drawer; no agent's output is passed to another agent — source: server CLAUDE.md, spec Non-goals, UT5.
- **C10** Client: page composes only; data only via `lib/hooks`; `queryOptions` factories; no query data in `useState`; pure rules in `helpers.ts`/`lib/*.ts` with tests; `"use client"` only on files with hooks/events; `@/` alias outside the folder; each folder one `index.ts` with named re-exports — source: skill `frontend-ui-architecture`.
- **C11** No hardcoded UI text; new keys in `client/messages/en/*` (only locale present) — source: client CLAUDE.md, NFR8.
- **C12** Shared components are presentational about text (`TruncatedName` takes strings as props); the promoted `FindingCard`/`RunTraceDrawer` keep their namespaces as a recorded legacy exception (P3), so every consumer test wraps `prReview`, `runs`, `evalCases` — source: client INSIGHTS 2026-11-20 (RunCostBadge).
- **C13** Sidebar entries only via the vendored `NAV` in `vendor/ui/nav.ts`, noted as a vendored change — source: client INSIGHTS 2026-11-26, client CLAUDE.md "Do not touch".
- **C14** Inline styles: when one border side differs (coloured column top border, severity left border), write every side as a longhand — source: client INSIGHTS 2026-11-20 (style shorthands).
- **C15** Keyboard-only checks (Tab, Enter/Space on checkboxes, toggle, view switch, tabs) are a browser check at the join point; `@testing-library/user-event` is not a dependency — source: client INSIGHTS 2026-12-04.
- **C16** Hook tests with fake timers set `notifyManager.setScheduler(queueMicrotask)`; `beforeEach` uses a block body — source: client INSIGHTS 2025-11-25 (TanStack + fake timers), 2026-11-26.
- **C17** Next 15.5 / next-intl 3: no Next 16 APIs (`proxy.ts`, `refresh()`) — source: client INSIGHTS 2026-11-24.
- **C18** No secret or key literal in code or fixtures; fake keys built at runtime; run errors shown as today (no request bodies logged) — source: root INSIGHTS 2026-11-24, server INSIGHTS 2026-12-06, NFR9.
- **C19** Run `npx eslint .` in each touched package (type-aware, `reportUnusedDisableDirectives` = error) — source: root INSIGHTS 2026-11-24.
- **C21** SSE: the multiplexed route follows the `/runs/:id/events` bridge (`routes.ts:65-109`): `rateLimit: false`, every `onDone` unsubscribed in `finally`, no unbounded wait (the stream ends when all members fired); the client keeps ≤ 1 status stream per page and closes it on unmount and when no member is running (P6 connection budget) — source: `server/src/platform/sse.ts`, HTTP/1.1 per-origin connection limit, spec E17.
- **C20** Cross-module triggers: none — the start is a direct use-case call and completion is written by the same executor; the AC37 gate reads agent-run statuses, which the executor itself sets to `done/failed/cancelled` before `completeMultiAgentRun`, so the gate never vetoes its own run. Wiring is still proven end to end by the S6 integration test with the real executor — source: root INSIGHTS 2026-12-04.

## 5. Implementation plan

Each step compiles and is testable on its own; order matters only where "depends on" says so.

### S1. Contracts: multi-agent DTOs + attribution fields — package: server (+ client copy) · depends on: — · stream: W1
- **Covers:** AC4, AC16, AC17, AC20–AC28, AC30, AC33, AC35, AC37, AC40, AC22 (enabling)
- **Files:** `server/src/vendor/shared/contracts/multi-agent.ts` (new), `server/src/vendor/shared/contracts/trace.ts` (changed), `server/src/vendor/shared/contracts/review-api.ts` (changed), `server/src/vendor/shared/index.ts` (changed); the same 4 paths under `client/src/vendor/shared/` (byte copy)
- **Change:** New file exports `MultiAgentRunRequest` (`agent_ids: z.array(z.string().uuid()).min(1).max(50)`), `MultiAgentRunStarted` (`id, pr_id, runs: z.array(ReviewRunTarget)`), `MultiAgentAgentStatus` enum (`running|done|failed|cancelled`), `MultiAgentAgentRun`, `MultiAgentVerdict` (`Severity | 'did_not_flag' | 'failed' | 'cancelled' | 'running'`), `MultiAgentIssue`, `MultiAgentRunDetail`, `AgentEstimate`, `MultiAgentRunDoneEvent` (`{ run_id: z.string() }`, the SSE payload) — shapes exactly as in §4 "API and contracts". `RunSummary` + `multi_agent_run_id: z.string().nullish()`; `ReviewRecord` + `multi_agent_run_id: z.string().nullish()`, `agent_deleted: z.boolean().nullish()`. Re-export from the barrel. Names must not clash with `observability.ts` (P5).
- **Skills to apply:** zod (Zod 3.25 API), typescript-expert
- **Rules that must hold:** C2
- **Tests:** none of its own (types); compiled by S4–S6 and S7.
- **Done when:** `diff -r server/src/vendor/shared client/src/vendor/shared` prints nothing (scoped check; `scripts/check-contracts.sh` runs at the join point).

### S2. Schema + migration: link, name snapshot, completion time — package: server · depends on: S1 · stream: W2
- **Covers:** AC16, AC22, AC30, AC35 (+ E10, E15)
- **Files:** `server/src/db/schema/runs.ts` (changed), `server/src/db/migrations/0022_<generated>.sql` + `meta/0022_snapshot.json` + `meta/_journal.json` (generated)
- **Change:** `agentRuns.multiAgentRunId: uuid('multi_agent_run_id').references(() => multiAgentRuns.id, { onDelete: 'set null' })` (declare `multiAgentRuns` before `agentRuns` or use the lazy reference), index `agent_runs_multi_agent_run_idx` on it; `agentRuns.agentName: text('agent_name')`; `multiAgentRuns.completedAt: timestamp('completed_at', { withTimezone: true })` + index `multi_agent_runs_pr_ran_at_idx (pr_id, ran_at)`. `pnpm db:generate`, then append to the SQL: `UPDATE agent_runs SET agent_name = agents.name FROM agents WHERE agents.id = agent_runs.agent_id AND agent_runs.agent_name IS NULL;`. `pnpm db:migrate` on the dev DB.
- **Skills to apply:** postgresql-table-design, drizzle-orm-patterns, onion-architecture, typescript-expert
- **Rules that must hold:** C3
- **Tests:** covered by S6's `multi-agent.it.test.ts` (Testcontainers applies every migration).
- **Done when:** the generated SQL contains only `ADD COLUMN` / `ADD CONSTRAINT` / `CREATE INDEX` / the backfill (`grep -c "DROP" server/src/db/migrations/0022_*.sql` → 0) and `pnpm db:migrate` succeeds (package typecheck runs at the join point).

### S3. Domain: multi-agent types, policies, errors, ports — package: server · depends on: S2 · stream: W2
- **Covers:** AC9, AC10, AC11, AC20, AC24, AC25, AC26, AC30, AC32, AC37 (+ E2, E6, E11–E14, E16, E19, E20, NFR2, UT5)
- **Files:** `server/src/modules/reviews/domain/multi-agent/types.ts` (new), `server/src/modules/reviews/domain/multi-agent/policies.ts` (new), `server/src/modules/reviews/domain/types.ts`, `ports.ts`, `errors.ts` (changed), `server/test/multi-agent-policies.test.ts` (new)
- **Change:**
  - types: `MultiAgentRunRecord { id, workspaceId, prId, prNumber, prTitle, ranAt, completedAt }`, `MultiAgentMemberRun { runId, agentId|null, agentName, agentDeleted, status, error, durationMs, costUsd, findingsCount, score, review: Review|null, findings: ReviewFinding[] }`, `FindingGroup { findingIds, runIds }`, `Issue`, `Verdict`, `AgentRunSample { agentId, durationMs, costUsd }`, `AgentEstimateValue`.
  - policies (pure): `normalizePath`, `overlapLength` (copied from `eval/domain/scoring.ts:10-31` with a comment, P2); `groupFindings(members): FindingGroup[]` (§3 rule; only `done` members); `buildIssues(members, groups): Issue[]` (lead finding, verdicts incl. `running`, `conflict`, sort by file/line); `isComparable(members)` (≥ 2 done); `runTotals(record, members, now?)` → `{ totalDurationMs|null, totalCostUsd|null, costPartial }` (sum of known costs; partial when any member's cost is null); `estimateFromSamples(samples)` → `{ avgDurationMs|null, avgCostUsd|null, sampleSize }` (≤ 10 already selected by the repo); `groupSiblings(groups, findingId): string[]`.
  - `NewAgentRun` + `agentName: string`, `multiAgentRunId?: string|null`; `ReviewsRepository` + `createMultiAgentRunUnlessActive(input)`, `completeMultiAgentRun(id, at)`, `getMultiAgentRun(workspaceId, id)`, `multiAgentMembers(id)`, `agentRunSamples(workspaceId)`, `multiAgentRunIdForReview(reviewId)`, `setFindingsAccepted(ids, at)`, `setFindingsDismissed(ids, at)`.
  - errors: `MultiAgentRunActive` (`code 'multi_agent_run_active'`, `details: { multi_agent_run_id }`), `MultiAgentRunNotFound` (`'multi_agent_run_not_found'`).
- **Skills to apply:** onion-architecture (domain ring rules), typescript-expert
- **Rules that must hold:** C1 (no Zod/Drizzle in domain, no import from `modules/eval`), NFR2 (no LLM type anywhere in `domain/multi-agent`)
- **Tests:** `multi-agent-policies.test.ts`: AC20 same file+overlap+category → 1 group; different category → 2 issues; `./a.ts` vs `a.ts` match; E12 two findings of one agent never grouped; AC32/E13 one finding overlapping two of another agent → paired with the larger overlap, tie → nearer start; three agents chain → one group; AC24 verdicts (severity / did_not_flag / failed / cancelled / running), E11 agent with 0 findings → did_not_flag everywhere, E19 verdict follows actual findings; AC25 conflict true/false cases (same severity all flagged → false; one did not flag → true; different severities → true); AC26/E14/E16 `isComparable` with 0, 1, 2 done; AC30/E20 totals with a null cost → partial; AC9/AC10 estimate means, all-null cost → null, empty → nulls.
- **Done when:** `pnpm exec vitest run test/multi-agent-policies.test.ts` passes · `npx eslint src/modules/reviews/domain` clean.

### S4. Infrastructure: multi-agent queries, snapshot name, reaper reason — package: server · depends on: S3 · stream: W2
- **Covers:** AC9, AC16, AC17, AC22, AC34, AC35, AC37, AC40 (+ E7, E10)
- **Files:** `server/src/modules/reviews/infrastructure/queries/multi-agent.repo.ts` (new), `infrastructure/queries/run.repo.ts`, `infrastructure/queries/review.repo.ts`, `infrastructure/review.repository.ts` (changed)
- **Change:**
  - `multi-agent.repo.ts`: `createMultiAgentRunUnlessActive(db, { workspaceId, prId, agents: {id, name, provider, model}[] })` in `db.transaction` with `select pg_advisory_xact_lock(hashtext(${prId}))`, active check (exists a `multi_agent_runs` row of the PR joined to an `agent_runs` row with `status='running'`), inserts, returns the discriminated union (§3); `completeMultiAgentRun(db, id, at)`; `getMultiAgentRun(db, workspaceId, id)` joined with `pull_requests` (number, title); `multiAgentMembers(db, id)` → agent runs ordered by `ran_at, id` with their review (by `reviews.run_id`) and findings, `agentDeleted = agent_id is null`; `agentRunSamples(db, workspaceId)` with `row_number() over (partition by agent_id order by ran_at desc)` ≤ 10, `status='done'`, `duration_ms is not null`, `agent_id is not null`; `multiAgentRunIdForReview(db, reviewId)`.
  - `run.repo.ts`: `createAgentRun` writes `agentName` + `multiAgentRunId`; `listRunsForPull` returns `multi_agent_run_id` and `agent_name: agentName ?? run.agentName`; `reapStaleRunningRuns` sets `error: sql\`coalesce(${t.agentRuns.error}, 'Interrupted: the server restarted while this run was in progress')\``.
  - `review.repo.ts`: `reviewsForPull` left-joins `agent_runs` on `reviews.run_id` to return `agentName`, `agentDeleted`, `multiAgentRunId` per review; `setFindingsAccepted/Dismissed(db, ids, at)` = one `UPDATE … WHERE id IN (…)` returning rows.
  - `review.repository.ts`: delegate every new port method (class keeps `implements ReviewsRepository`).
- **Skills to apply:** drizzle-orm-patterns (transactions, `sql` template, window functions), onion-architecture (repository implements port, returns domain types, no business decisions beyond the atomic insert), typescript-expert
- **Rules that must hold:** C1, C3 (no schema change here), C20
- **Tests:** exercised against real Postgres by S6 `multi-agent.it.test.ts` (estimates window, active refusal, snapshot, reaper reason).
- **Done when:** `npx eslint src/modules/reviews/infrastructure` clean (scoped; typecheck at the join point).

### S5. Application: start use case, parallel executor, detail/estimates reads, grouped decisions — package: server · depends on: S4 · stream: W2
- **Covers:** AC4, AC9, AC13, AC14, AC15, AC16, AC17, AC19, AC20–AC26, AC30, AC34, AC35, AC37 (+ E4, E5, E8, E21, NFR2, NFR3, UT5)
- **Files:** `server/src/modules/reviews/application/multi-agent.ts` (new), `application/service.ts`, `application/run-executor.ts`, `application/findings.ts`, `application/helpers.ts` (changed), `server/test/run-executor-parallel.test.ts` (new), `server/test/reviews-multi-agent.test.ts` (new), `server/test/reviews-service.test.ts` (changed only if a case assumed sequential order)
- **Change:**
  - `run-executor.ts`: `executeRuns(workspaceId, pull, repo, jobs, logger, opts?: { multiAgentRunId?: string })`; after diff + intent (unchanged, AC13), `await Promise.allSettled(jobs.map(runJob))` where `runJob` is the existing per-agent body (AC14/AC15); then if `opts.multiAgentRunId`, `await this.repo.completeMultiAgentRun(id, new Date()).catch(log)`; the `failAll` path (E4) also completes the multi-agent run.
  - `application/multi-agent.ts` (functions taking `ReviewRunDeps & { agents }` pieces, like `findings.ts`): `startMultiAgentRun(d, executor, workspaceId, prId, agentIds, logger)` → resolve pull/repo/agents (dedupe ids; `RunAgentNotFound`), call `createMultiAgentRunUnlessActive`, throw `MultiAgentRunActive` on `active`, `void executor.executeRuns(…, { multiAgentRunId }).catch(log)` (C5), return `{ id, pr_id, runs }`; `getMultiAgentRunView(repo, workspaceId, id)` → record + members → `groupFindings` → `buildIssues` → `runTotals` → `isComparable` (no LLM dep in signature, NFR2); `agentEstimates(repo, workspaceId)` → group samples by agent → `estimateFromSamples`; `multiAgentLiveRunIds(repo, workspaceId, id)` → `MultiAgentRunNotFound` or `{ running, settled }` run ids from the members' DB status (P6).
  - `service.ts`: public methods `startMultiAgentRun`, `multiAgentRun`, `agentEstimates`, `multiAgentLiveRunIds` delegating to the above; `runReview` passes `agentName` into `createAgentRun`; `reviewsForPull` uses the snapshot name (fallback: current name lookup as today) and passes `multi_agent_run_id` / `agent_deleted` through `reviewToDto` (`helpers.ts`).
  - `findings.ts`: after the workspace check, `const maId = await repo.multiAgentRunIdForReview(ctx.review.id)`; if set, members → `groupFindings` → `groupSiblings(findingId)`; stamp `[findingId, ...siblings]` via `setFindingsAccepted/Dismissed`; return the clicked finding's DTO.
- **Skills to apply:** onion-architecture (narrow deps, no `Container`, domain errors), typescript-expert
- **Rules that must hold:** C1, C5, C6, C9, C20
- **Tests:**
  - `run-executor-parallel.test.ts` (fakes for repo/runBus/runLog, `MockLLMProvider` whose `completeStructured` resolves an "entered" promise and waits on a release gate — no wall-clock sleeps, server INSIGHTS 2026-11-26): AC15 all 3 agents enter the LLM call before any is released; AC13 `git.diff` and `intent.forReview` called once for 3 jobs; AC14/E5 one agent's LLM rejects → the other two complete `done` and the failed one `failed` with its reason; E8 cancelling one run → `cancelled`, others `done`; E4 diff failure → every run `failed` with the same reason and `completeMultiAgentRun` called; NFR3 LLM call count per agent equals the single-agent run count; AC19/UT5 each saved trace's log contains only its own agent's "Starting review with agent" line and its stats (tokens, cost, grounding); `completeMultiAgentRun` called once after all settle.
  - `reviews-multi-agent.test.ts` (in-memory fake repository): AC4 start creates exactly the ticked agents (disabled agent allowed), duplicate ids deduped, unknown id → `agent_not_found`; AC37 `active` → throws `MultiAgentRunActive` with `details.multi_agent_run_id`; AC34/E21 accept on a grouped finding stamps every sibling, a non-grouped finding stamps only itself, a finding outside a multi-agent run behaves as before; detail view: AC20/AC32 groups, AC24–AC26 verdicts/conflict/comparable, AC30 totals; AC9 estimates per agent; AC17/P6 `multiAgentLiveRunIds` splits members into running / settled, foreign workspace → `multi_agent_run_not_found`.
- **Done when:** `pnpm exec vitest run test/run-executor-parallel.test.ts test/reviews-multi-agent.test.ts test/reviews-service.test.ts` passes · `npx eslint src/modules/reviews/application` clean.

### S6. HTTP: routes, schemas, presenter, error codes, API map — package: server · depends on: S5 · stream: W2
- **Covers:** AC4, AC9, AC12, AC16, AC17, AC21, AC22, AC27, AC30, AC34, AC35, AC37, AC40 (+ E7, E15, E17, NFR1, NFR9)
- **Files:** `server/src/modules/reviews/http/routes.ts`, `http/schemas.ts`, `http/presenter.ts`, `server/src/platform/errors.ts`, `server/README.md` (changed), `server/test/multi-agent.it.test.ts` (new)
- **Change:** `POST /pulls/:id/multi-agent-runs` (`schema: { params: IdParams, body: MultiAgentRunBody }`, rate limit 10/min, handler: context → `service.startMultiAgentRun` → return started DTO); `GET /multi-agent-runs/:id` (response schema `MultiAgentRunDetail`, presenter `presentMultiAgentRun` maps domain → snake_case DTO incl. `FindingRecord`s via the existing `findingRowToDto`); `GET /agent-estimates` (response `z.array(AgentEstimate)`); `GET /multi-agent-runs/:id/events` (P6, §3 "Live status"): `{ schema: { params: IdParams }, config: { rateLimit: false } }`, `await service.multiAgentLiveRunIds(...)` **before** `reply.sse(...)` so a 404 is a normal JSON error, then an async generator modelled on `/runs/:id/events` that yields `{ id, event: 'run_done', data: JSON.stringify({ run_id }) }` for settled ids first, then per `runEvents.onDone` of each running id, breaks when all fired, and unsubscribes every `onDone` in `finally` (C21). Add `multi_agent_run_active: 409`, `multi_agent_run_not_found: 404` to `DOMAIN_STATUS`. Update the route comment block and `server/README.md` "API map" (reviews row).
- **Skills to apply:** fastify-best-practices (route options, rate limit, response schema), onion-architecture (one use-case call per handler, presenter), zod, typescript-expert
- **Rules that must hold:** C1, C4, C7, C8, C18, C21
- **Tests:** `multi-agent.it.test.ts` (Testcontainers, `MockLLMProvider` + `MockGitClient({ diff })`, fixture style of `reviews.it.test.ts`): AC4/AC16 POST with 2 of 3 agent ids → 2 `agent_runs` with the same `multi_agent_run_id`, GET detail lists exactly those 2; AC12 detail readable again by id after the runs settle (reload); AC37 a second POST while one is running → 409 `multi_agent_run_active` with `details.multi_agent_run_id` (hold the first run with a gated mock LLM); AC20/AC21/AC23 two agents returning overlapping same-category findings → one issue with both `finding_ids` and both originals unchanged in `agents[].findings`; AC34/E22 `POST /findings/:id/accept` on one → both originals have `accepted_at` in GET detail and in `GET /pulls/:id/reviews`; AC35/E10 rename agent → detail and reviews keep the old name; delete agent → `agent_deleted: true`; AC40 `GET /pulls/:id/runs` carries `multi_agent_run_id`, a legacy `/review` run carries null (E15); AC9/AC10 `GET /agent-estimates` after runs: averages, agent without done runs absent; E7 insert a `running` row, call `reviewService.reapStaleRuns()` → `failed` with the interruption reason; AC17/NFR1/P6 SSE (pattern of `reviews.it.test.ts:348`): after a 2-agent run settles, `GET /multi-agent-runs/:id/events` returns two `event: run_done` frames with both run ids and completes; with one member held `running` by a gated mock LLM, the stream emits `run_done` for the settled one, then the held one's id after release, then ends; unknown id → 404 JSON (no stream); a reaped member (E7) is emitted at once; AC22 body never contains a secrets-file value (NFR9 smoke: assert no `apiKey`-like field).
- **Done when:** `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run test/multi-agent.it.test.ts` passes · `pnpm exec vitest run test/architecture.test.ts` passes · `npx eslint src/modules/reviews src/platform` clean.

### S7. Client data: pure helpers + hooks — package: client · depends on: S1 · stream: W3
- **Covers:** AC4, AC5, AC9, AC10, AC11, AC12, AC17, AC34, AC37 (+ E2, E7, E17, NFR1, NFR6, UT2)
- **Files:** `client/src/lib/multi-agent.ts` (new), `client/src/lib/multi-agent.test.ts` (new), `client/src/lib/hooks/multi-agent.ts` (new), `client/src/lib/hooks/multi-agent.test.tsx` (new), `client/src/lib/hooks/parse-run-done-event.ts` + `parse-run-done-event.test.ts` (new), `client/src/lib/hooks/multi-agent-live.test.tsx` (new)
- **Change:**
  - `lib/multi-agent.ts` (no React): `defaultSelection(agents): Set<string>` (enabled ids, AC5); `toggle`, `clearSelection`, `selectAll`; `estimateFor(estimates, agentId)`; `formatSeconds(ms)` → `"8.2s"`; `formatUsd(n)` → `"$0.06"`; `totalEstimate(selected, estimates)` → `{ timeMs|null, costUsd|null }` (max / sum of known, AC11, E2); `activeRunIdFromError(err: unknown): string|null` (ApiError 409 `multi_agent_run_active` → `details.multi_agent_run_id`); `multiAgentResultsHref(repoId, runId)`; `truncateTitle(title, max = 200)` (UT2).
  - `lib/hooks/multi-agent.ts`: `multiAgentQueries.detail(id)` key `["multi-agent-run", id]`, `.estimates()` key `["agent-estimates"]`; `useMultiAgentRun(id)` (plain query, **no** `refetchInterval` — P4 rejected); `useMultiAgentLiveStatus(id, detail)` (P6, §3 "Live status"): derive `hasRunning` from the detail during render; an effect keyed on `[id, hasRunning, attempt]` opens one `EventSource(`${API_BASE}/multi-agent-runs/${id}/events`)` only while `hasRunning`, listens to `run_done` (payload checked by `parseRunDoneEvent`, a local guard returning `{ run_id } | null`) → `qc.invalidateQueries(multiAgentQueries.detail(id))`; `onerror` (the server ending the stream also fires it) → `es.close()`, invalidate once, and if `attempt < 3` schedule `setAttempt(a => a + 1)` after 1000 ms (the effect re-runs and reopens only if the refreshed detail still has a running member); cleanup closes the source and clears the timer. It does **not** reuse `useRunEvents` (that hook toasts every `error` event and opens one connection per run). `useAgentEstimates()`; `useStartMultiAgentRun()` mutation (`POST /pulls/:prId/multi-agent-runs`, on success invalidate `reviewQueries.runs/activeRuns/forPull(prId)` and `estimates`); `useMultiAgentFindingAction(runId, prId)` wrapping `POST /findings/:id/:action`, invalidating the detail and `reviewQueries.forPull(prId)` (AC34, E22). Types imported with `import type` from `@devdigest/shared`.
- **Skills to apply:** frontend-ui-architecture (queryOptions factories, no `export *` addition to `lib/hooks/index.ts`), react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C2 (type-only imports), C10, C16, C21
- **Tests:** `multi-agent.test.ts`: AC5 enabled ticked / disabled not; AC10/E2 missing time or cost → null; AC11 max time + sum cost ignoring missing; AC37 error → run id, other errors → null; UT2 201-char title truncated, 200 not. `multi-agent.test.tsx` (fetch mocked): AC4 start posts `{ agent_ids }` to the PR; AC34 action invalidates the detail query; `useMultiAgentRun` sets no polling interval. `multi-agent-live.test.tsx` (fake `EventSource` on `globalThis` as in `run-events.test.tsx`; fake timers + `notifyManager.setScheduler(queueMicrotask)`, C16): AC17/NFR1 exactly **one** source is opened for a detail with 3 running members (E17: still one with 12); a `run_done` frame triggers a refetch of the detail; no source when no member is running; the source closes on unmount and once the refetched detail has no running member; stream end/error → refetch + one reopen after 1 s while a member is still running, at most 3 reopens (E7); a malformed frame is ignored. `parse-run-done-event.test.ts`: valid / missing `run_id` / non-JSON.
- **Done when:** `npx -y pnpm@10 vitest run src/lib/multi-agent.test.ts src/lib/hooks/multi-agent.test.tsx src/lib/hooks/multi-agent-live.test.tsx src/lib/hooks/parse-run-done-event.test.ts` passes · `npx eslint src/lib/multi-agent.ts src/lib/hooks/multi-agent.ts` clean.

### S8. Promote FindingCard and RunTraceDrawer; add TruncatedName — package: client · depends on: S1 · stream: W3
- **Covers:** AC18, AC23, AC29, AC38 (+ UT1, UT4, NFR7)
- **Files:** move `client/src/app/repos/[repoId]/pulls/[number]/_components/FindingCard/**` → `client/src/components/finding-card/**` and its `TurnIntoEvalAction/**` → `client/src/components/finding-card/_components/TurnIntoEvalAction/**`; move `…/_components/RunTraceDrawer/**` (incl. `_components/`) → `client/src/components/run-trace-drawer/**`; new `client/src/components/truncated-name/{TruncatedName.tsx,index.ts,helpers.ts,TruncatedName.test.tsx}`; update imports in `…/_components/FindingsPanel/FindingsPanel.tsx`, `…/_components/DiffTab/DiffTab.tsx`, `…/_components/PrDetailView/PrDetailView.tsx`
- **Design:** `docs/features/multi-agent-review/design/results-tabs-detail.png` (expanded card: no Learn, no Reply to author), `docs/features/multi-agent-review/design/results-columns.png` (truncation context)
- **Change:** `git mv` the folders (tests move with them); fix relative imports to `@/components/...`; `FindingCard` gets one optional prop `extra?: React.ReactNode` rendered in the meta row (the caller passes the translated "Also found by …" text, AC23) — no other behaviour change; `RunTraceDrawer` unchanged (default export kept + named export added to its `index.ts`). `TruncatedName({ text, as?, style? })` per §3 (AC38), no `useTranslations`.
- **Skills to apply:** frontend-ui-architecture (promotion rule, folder naming kebab-case under `components/`), react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C10, C12, C14, NFR7 (PR page renders identically)
- **Tests:** moved `FindingCard.test.tsx`, `TurnIntoEvalAction.test.tsx`, `RunTraceDrawer.test.tsx`, `helpers.test.ts` pass from their new paths; new FindingCard case: `extra` renders (AC23); AC29 existing case asserts Accept/Dismiss/Turn into eval case and **no** "Learn"/"Reply" text; `TruncatedName.test.tsx`: with `scrollWidth > clientWidth` mocked → `title` = full text, focusable, tooltip shown on focus with the full name (AC38); not truncated → no tabIndex.
- **Done when:** `npx -y pnpm@10 vitest run src/components/finding-card src/components/run-trace-drawer src/components/truncated-name "src/app/repos/[repoId]/pulls/[number]/_components/FindingsPanel" "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab"` passes · `npx eslint src/components "src/app/repos/[repoId]/pulls"` clean.

### S9. Messages and sidebar entry — package: client · depends on: — · stream: W3
- **Covers:** AC6 (+ NFR8; enables AC1–AC3, AC7, AC10, AC11, AC17, AC23–AC26, AC30, AC31, AC33, AC35, AC37, AC40 texts)
- **Files:** `client/messages/en/multiAgent.json` (new), `client/messages/en/prReview.json` (changed), `client/src/vendor/ui/nav.ts` (changed — vendored, note it in the commit)
- **Design:** `docs/features/multi-agent-review/design/configure-run-empty.png` (sidebar placement under GLOBAL)
- **Change:** `nav.ts`: add `{ section: "GLOBAL", items: [{ key: "multi-agent", label: "Multi-Agent Review", icon: "Users", href: "/repos/:repoId/multi-agent" }] }` after SKILLS LAB (check the icon exists in `vendor/ui/icons.tsx`, else use `Cpu`). `prReview.json` `runReview.*`: `pickHeading` "PICK AGENTS TO RUN", `clear` "Clear", `runMulti` "Run multi-agent review ({count})", `disabledHint` "disabled", `noEstimate` "no estimate", `noAgents` "No agents yet — create one", `activeRun` "A multi-agent review is already running for this PR", `openActiveRun` "Open its results"; `timeline.openMultiAgent` "Open multi-agent results"; `reviewRun.deletedSuffix` "(deleted)". `multiAgent.json`: `configure.{crumb, title "Run a Multi-Agent Review", subtitle, step1 "Pull request", step2 "Agents to run", selectPr, emptyTitle "Pick a pull request first", emptyBody "Choose which PR to review above, then select the agents to run on it.", selectAll "Select all", disabledHint, noEstimate, noAgents, run "Run multi-agent review ({count})", total "≈ {time} · {cost} · parallel fan-out", activeRun, openActiveRun}`, `results.{crumb, title "Multi-Agent Review", meta "{count} agents · parallel · {time} total · {cost}", partial "partial", unknownTime, view.{columns,tabs}, viewSwitch (aria-label), allFindings "All findings", status.{running "Running", done "Done", failed "Failed", cancelled "Cancelled"}, failedNoReason, viewTrace "View trace", findingsCount (ICU plural), noFindings, alsoFoundBy "Also found by {names}", foundBy, deletedSuffix "(deleted)", score, time, cost, noSummary, announce "{agent}: {status}"}`, `disagree.{title "WHERE AGENTS DISAGREE", onlyConflicts "Show only conflicts", needTwo "Needs at least two finished agents to compare", didNotFlag "did not flag", failed "failed", cancelled "cancelled", running "Running", noRows, location "{file}:{line}"}`, `severity.{CRITICAL,WARNING,SUGGESTION}`.
- **Skills to apply:** next-best-practices (next-intl 3 message files), frontend-ui-architecture
- **Rules that must hold:** C11, C13, C17
- **Tests:** JSON validity is checked by S10–S14 component tests that load these namespaces.
- **Done when:** `jq -e . client/messages/en/multiAgent.json client/messages/en/prReview.json` succeeds · `npx eslint src/vendor/ui/nav.ts` clean.

### S10. PR page: agent picker in Run Review — package: client · depends on: S7, S8, S9 · stream: W4
- **Covers:** AC1, AC2, AC3, AC4, AC5, AC10, AC12, AC31, AC36, AC37, AC38 (+ E1, E3, E9, NFR5, NFR7)
- **Files:** `…/pulls/[number]/_components/RunReviewDropdown/RunReviewDropdown.tsx`, `constants.ts`, `styles.ts`, `index.ts`, `RunReviewDropdown.test.tsx` (changed); `…/RunReviewDropdown/_components/AgentPicker/{AgentPicker.tsx,index.ts,styles.ts,hooks/usePopover.ts}` (new)
- **Design:** `docs/features/multi-agent-review/design/pr-page-agent-picker.png`
- **Change:** The trigger button stays ("Run Review", `loading` while pending). Clicking opens `AgentPicker`: merged/closed warning row first when `warnMerged` (E3); heading + "Clear" (AC3); one row per agent (`Checkbox` + `TruncatedName` + estimated time or "no estimate", disabled agents unticked with "disabled", AC1/AC5/AC10/AC38); "Run multi-agent review (N)" disabled when N = 0 or while the mutation is pending (AC2/AC36); "Configure agents…" → `/agents`; no agents → "No agents yet — create one" link (AC31/E1). Selection = local state initialised by `defaultSelection` when the popover opens (derived per open, not synced via effect). Run: `onRunStart` → `useStartMultiAgentRun` → `onRunsStarted(runIds)` → `router.push(multiAgentResultsHref(repoId, id))` (AC12, NFR7 callbacks kept); on error, `activeRunIdFromError` → inline message + link to that run (AC37), otherwise existing error handling; `onRunSettled` in `finally`. Escape and outside click close; focus returns to the trigger (NFR5).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices (`useRouter`/`useParams` from `next/navigation`), react-testing-library, typescript-expert
- **Rules that must hold:** C10, C11, C12, C14, C15, NFR7
- **Tests:** `RunReviewDropdown.test.tsx` (fetch mocked, wrap `prReview` + any promoted namespace): AC1 heading, a checkbox per agent with time/"no estimate"; AC5 enabled ticked, disabled unticked with "disabled"; AC3 Clear unticks all → AC2 button disabled; AC4 run posts only ticked ids; AC12 router pushed to the results href; AC36 button disabled while the POST is pending (single request after two clicks); AC37 409 → message + link with the returned id; AC31 no agents → link to `/agents`; E3 merged warning still rendered.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown"` passes · `npx eslint "src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown"` clean.

### S11. PR page: history link and deleted-agent suffix — package: client · depends on: S9 · stream: W4
- **Covers:** AC40, AC35 (+ E10, NFR7)
- **Files:** `…/_components/RunHistory/RunHistory.tsx`, `RunHistory.test.tsx`, `…/_components/FindingsTab/FindingsTab.tsx`, `…/_components/ReviewRunAccordion/ReviewRunAccordion.tsx`, `ReviewRunAccordion.test.tsx` (changed)
- **Design:** none for these rows (spec gives no design for AC40; follow the existing row style)
- **Change:** `RunHistory` gets `multiAgentHref?: (multiAgentRunId: string) => string`; on a run with `multi_agent_run_id` render a `next/link` "Open multi-agent results" (AC40). `FindingsTab` passes `(id) => multiAgentResultsHref(repoId, id)`. `ReviewRunAccordion` appends `t("reviewRun.deletedSuffix")` after `review.agent_name` when `review.agent_deleted` (AC35). Everything else unchanged.
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library
- **Rules that must hold:** C10, C11, NFR7
- **Tests:** `RunHistory.test.tsx`: AC40 link present with the right href only for grouped runs; ungrouped run unchanged (E15/NFR7); `ReviewRunAccordion.test.tsx` › AC35 "(deleted)" after the name when `agent_deleted`, plain name otherwise.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/pulls/[number]/_components/RunHistory" "src/app/repos/[repoId]/pulls/[number]/_components/ReviewRunAccordion"` passes · eslint on the 3 folders clean.

### S12. Configure run page — package: client · depends on: S7, S8, S9 · stream: W5
- **Covers:** AC2, AC4, AC5, AC6, AC7, AC8, AC10, AC11, AC12, AC31, AC36, AC37, AC38 (+ E1, E2, E9, UT2, NFR5)
- **Files:** `client/src/app/repos/[repoId]/multi-agent/page.tsx` (new), `…/multi-agent/_components/ConfigureRunView/{ConfigureRunView.tsx,index.ts,styles.ts,helpers.ts,helpers.test.ts,ConfigureRunView.test.tsx}` (new), `…/ConfigureRunView/_components/{PrSelectStep,AgentCardsStep,RunBar}/**` (new), `client/README.md` (UI route map)
- **Design:** `docs/features/multi-agent-review/design/configure-run-empty.png`, `docs/features/multi-agent-review/design/configure-run-selected.png`
- **Change:** `page.tsx` renders `ConfigureRunView` only. View: `AppShell` with breadcrumb "Multi-Agent Review › Configure run"; title/subtitle; step 1 PR selector over `usePulls(repoId)` (`SearchableSelect` or `SelectInput`, label "#N · title" via `truncateTitle`, UT2; optional `?pr=` preselect); step 2: no PR → empty state (AC7); PR chosen → one card per agent (checkbox, `TruncatedName`, description, time · cost or "no estimate", AC8/AC10/AC38), "Select all" (AC8), disabled agents unticked with hint (AC5), no agents → "No agents yet — create one" (AC31); `RunBar`: button "Run multi-agent review (N)" disabled when no PR or N = 0 or pending (AC2/AC36), total "≈ … · parallel fan-out" from `totalEstimate` (AC11); start → push results (AC12); 409 → message + link (AC37). Card colours: neutral tokens (no per-agent colour in the data); severity of the design's tinted borders is not data-driven.
- **Skills to apply:** frontend-ui-architecture, next-best-practices, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C10, C11, C12, C14, C15, C17
- **Tests:** `ConfigureRunView.test.tsx`: AC6 title + both steps; AC7 empty state and disabled button with no PR (E18); AC8 cards with description + estimates, Select all ticks all; AC5 defaults; AC10 "no estimate"; AC11 total text from two agents (max time, sum cost); AC2 disabled with 0 ticked; AC4/AC12 posts ticked ids then navigates; AC36 disabled while pending; AC37 409 message + link; AC31 empty agents link. `helpers.test.ts` for any view-local rule.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/multi-agent/_components"` passes · `npx eslint "src/app/repos/[repoId]/multi-agent"` clean.

### S13. Results page: header, Columns, Tabs, finding actions — package: client · depends on: S7, S8, S9 · stream: W5
- **Covers:** AC12, AC17, AC18, AC21, AC23, AC27, AC28, AC29, AC30, AC33, AC34, AC35, AC38, AC39 (+ E6, E7, E11, E20, E22, NFR1, NFR5, UT1, UT3)
- **Files:** `client/src/app/repos/[repoId]/multi-agent/[runId]/page.tsx` (new), `…/[runId]/_components/MultiAgentResultsView/{MultiAgentResultsView.tsx,index.ts,styles.ts,helpers.ts,helpers.test.ts,MultiAgentResultsView.test.tsx}` (new), `…/[runId]/_components/ResultsHeader/**`, `AgentColumns/**` (incl. `_components/AgentColumn`), `AgentTabs/**` (incl. `_components/AllFindingsTab`, `_components/AgentSummaryCard`) (new)
- **Design:** `docs/features/multi-agent-review/design/results-columns.png`, `docs/features/multi-agent-review/design/results-tabs-detail.png`
- **Change:** `page.tsx` renders the view with `runId`. `useMultiAgentRun(runId)` + `useMultiAgentLiveStatus(runId, data)` (one SSE stream while any agent runs, P6); loading / error (404 → `ErrorState`) / data early returns. `helpers.ts` (pure): `statusKey(status)`, `alsoFoundBy(detail, findingId) → string[]` (names of the other agents of its issue, AC23), `agentLabel(name, deleted, suffix)` (AC35), `headerTime(detail, now)` (measured or elapsed or null, §3), `issueEntries(detail)` for All findings (AC33). `ResultsHeader`: "#N" + title (plain, `truncateTitle`, UT2), view switch Columns/Tabs (`?view`, `aria-pressed` buttons), meta line with "partial" when `cost_partial` (AC30/E20). Columns (AC27/AC39): flex row `overflowX: auto`, each column `flex: 0 0 280px` — name (`TruncatedName`), status text (AC17, failure reason when failed incl. E7 text), score (`CircularScore`), time, cost, findings as title + `file:line` plain text (UT3) + "Also found by …" (AC23), count, "View trace". Tabs (AC28/AC33): `Tabs` with "All findings" first, then one tab per agent "name score"; All findings entries: title, severity text, `file:line`, agent names — each name expands that agent's original as a `FindingCard` (AC21); agent tab: summary card (score, summary, time, cost, View trace) + `FindingCard`s with `extra` = "Also found by …", no `repoFullName` (UT3), `onAction` → `useMultiAgentFindingAction` (AC29/AC34). "View trace" opens the promoted `RunTraceDrawer` with `running = status === "running"` (AC18). All status/severity also as text (NFR5).
- **Skills to apply:** frontend-ui-architecture, next-best-practices (`useSearchParams` for view/tab), react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C10, C11, C12, C14, C15, C16
- **Tests:** `helpers.test.ts`: AC23 names, AC35 suffix, AC30 time (measured / elapsed / unknown), AC33 entries. `MultiAgentResultsView.test.tsx` (fetch mocked; wrap `multiAgent`, `prReview`, `runs`, `evalCases`): AC27 one column per agent with name, status, score, time, cost, findings, count, View trace; AC17 statuses Running/Done/Failed (+reason)/Cancelled as text, and a fake-`EventSource` `run_done` frame followed by the mocked second detail response flips "Running" to "Done" without a reload (NFR1); E6 all failed; AC28 tab labels with scores and the summary card; AC33 "All findings" is the first tab; AC21 an issue lists both agents and opens each original with unchanged title/severity/category/confidence/rationale/suggestion; AC29 expanded card shows Accept/Dismiss/Turn into eval case, not Learn/Reply; AC34 Accept posts once and the detail is invalidated; AC18 View trace opens the drawer on the Live log for a running agent; AC30 header line with "partial"; AC38 long name has `title`; AC39 columns container has horizontal overflow style; UT1 a rationale with `<script>` renders as text; UT3 no anchor around file paths.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/multi-agent/[runId]/_components"` passes · `npx eslint "src/app/repos/[repoId]/multi-agent/[runId]"` clean.

### S14. Results page: disagreement block and status announcer — package: client · depends on: S13 · stream: W5
- **Covers:** AC24, AC25, AC26 (+ E6, E11, E14, E16, E18, E19, NFR5, NFR6)
- **Files:** `…/[runId]/_components/DisagreementBlock/{DisagreementBlock.tsx,index.ts,styles.ts,helpers.ts,helpers.test.ts,DisagreementBlock.test.tsx}` (new), `…/[runId]/_components/StatusAnnouncer/{StatusAnnouncer.tsx,index.ts,helpers.ts,helpers.test.ts}` (new), `…/MultiAgentResultsView/MultiAgentResultsView.tsx` (mount both)
- **Design:** `docs/features/multi-agent-review/design/results-columns.png`, `docs/features/multi-agent-review/design/results-tabs-detail.png` (block under both modes)
- **Change:** `DisagreementBlock({ detail })`: title, "Show only conflicts" toggle (off by default, `Toggle` with an accessible name or a `role="switch"` button), `comparable === false` → AC26 text; else one row per issue: `file:line` + title, then one cell per agent of the run: agent name + verdict text (severity label / "did not flag" / "failed" / "cancelled" / "Running") with a coloured dot as decoration only (NFR5); filter `issue.conflict` when on (AC25). No reason text under "did not flag" (OQ7). `StatusAnnouncer({ agents })`: visually hidden `role="status" aria-live="polite"` region; `helpers.announcements(prev, next)` returns "<agent>: <status>" lines for changed statuses (kept in a ref between renders, no focus change — NFR6).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C10, C11, C14, C15
- **Tests:** `helpers.test.ts` (block): filter rows by conflict, verdict label keys. `DisagreementBlock.test.tsx`: AC24 a row lists every agent of the run (not others, E18) with severity / did not flag / failed / cancelled; AC25 toggle hides non-conflict rows; AC26/E14/E16 message with < 2 done. `StatusAnnouncer` helpers: NFR6 changed status → one message, unchanged → none.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/multi-agent/[runId]/_components/DisagreementBlock" "src/app/repos/[repoId]/multi-agent/[runId]/_components/StatusAnnouncer" "src/app/repos/[repoId]/multi-agent/[runId]/_components/MultiAgentResultsView"` passes · eslint on the folders clean.

### S15. Join-point browser checks and NFR4 measurement — package: — (main session, manual; no code) · depends on: all streams DONE + Verification green · stream: join
- **Covers:** AC15, AC38, AC39 (+ NFR4, NFR5, NFR6, NFR9, AC19)
- **Files:** `docs/features/multi-agent-review/run.md` (measurement + browser-check section; main session writes it, doc-writer folds it into the implementation record)
- **Design:** all five files under `docs/features/multi-agent-review/design/`
- **Change:** On the dev stack (`./scripts/dev.sh`), a PR with real patches (root INSIGHTS 2026-11-30: fojor/crm #2) and a working model key (root INSIGHTS 2026-12-05): (1) run 1 agent, then the same PR with 3 agents via the picker; record unadjusted: wall-clock (`total_duration_ms`), each agent's `duration_ms`, total cost, total tokens (sum of `tokens_in+tokens_out` from `GET /pulls/:id/runs`), raw finding count (sum of `findings_count`), grouped finding count (`issues.length` from `GET /multi-agent-runs/:id`) — NFR4; check AC15: wall-clock minus the shared prep (from the trace log timestamps of "Diff ready"/"Intent") ≤ longest agent + 5 s. (2) Keyboard: Tab through picker checkboxes (Space/Enter toggles), Clear, Run; Configure page cards; results view switch, tabs, "Show only conflicts", View trace — visible focus and names (NFR5). (3) Long agent name (rename an agent to 80 chars): truncated, full name on hover and on focus (AC38); 10 agents → columns scroll horizontally (AC39). (4) Screen reader / accessibility tree shows the status announcements (NFR6); in DevTools › Network the results page holds exactly one `/multi-agent-runs/:id/events` stream during a 10-agent run (E17) and each column turns Done within 2 s of its `run_done` frame (NFR1). (5) Trace drawer of a run shows tokens, cost, grounding drops (AC19); no key-like strings on the page or in the server log (NFR9).
- **Skills to apply:** — (not an implementer step)
- **Rules that must hold:** C15, C18
- **Tests:** manual; results recorded in `run.md`.
- **Done when:** `run.md` holds the NFR4 table with real numbers for 1 and 3 agents and a pass/fail line per check above.

### Contracts & migrations
- `contracts/multi-agent.ts` (new), `contracts/trace.ts`, `contracts/review-api.ts`, `index.ts` → both `vendor/shared` copies; `scripts/check-contracts.sh` at the join point (also runs `check-contract-runtime-imports.mjs`; the client imports these files type-only).
- `0022_*` add-only migration (expand only; no contract phase needed) → `pnpm db:generate`, hand-append the backfill, `pnpm db:migrate`.

### Verification

| Package | Commands (in this order) |
|---------|--------------------------|
| contracts | `./scripts/check-contracts.sh` (repo root) |
| server | `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `npx eslint .` · `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run .it.test` |
| client | `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .` · open `/repos/<id>/multi-agent` and a results page in the dev build (runtime contract import check, client INSIGHTS 2026-11-20) |
| mcp | `npm run typecheck` (additive `RunSummary` field) |

### AC coverage

| AC | Steps | Test that proves it (file › case) |
|----|-------|-----------------------------------|
| AC1 | S9, S10 | `RunReviewDropdown.test.tsx` › heading, checkbox per agent with time |
| AC2 | S10, S12 | `RunReviewDropdown.test.tsx` › Clear → disabled; `ConfigureRunView.test.tsx` › disabled with no PR / 0 ticked |
| AC3 | S10 | `RunReviewDropdown.test.tsx` › Clear unticks all |
| AC4 | S1, S5, S6, S7, S10, S12 | `multi-agent.it.test.ts` › POST 2 of 3 agents → 2 runs in one multi-agent run; `reviews-multi-agent.test.ts` › start creates ticked agents only |
| AC5 | S7, S10, S12 | `multi-agent.test.ts` › defaultSelection; `RunReviewDropdown.test.tsx` › enabled ticked, disabled hint |
| AC6 | S9, S12 | `ConfigureRunView.test.tsx` › title + steps; S15 sidebar check |
| AC7 | S12 | `ConfigureRunView.test.tsx` › empty state |
| AC8 | S12 | `ConfigureRunView.test.tsx` › cards + Select all |
| AC9 | S3, S4, S5, S6 | `multi-agent-policies.test.ts` › estimate means; `multi-agent.it.test.ts` › GET /agent-estimates |
| AC10 | S3, S7, S10, S12 | `multi-agent.test.ts` › missing → null; `ConfigureRunView.test.tsx` › "no estimate" |
| AC11 | S7, S12 | `multi-agent.test.ts` › totalEstimate max/sum; `ConfigureRunView.test.tsx` › total text |
| AC12 | S6, S10, S12, S13 | `RunReviewDropdown.test.tsx` › router push; `multi-agent.it.test.ts` › detail readable by id after settle |
| AC13 | S5 | `run-executor-parallel.test.ts` › diff + intent once for 3 jobs |
| AC14 | S5 | `run-executor-parallel.test.ts` › one LLM failure, others done; cancel one |
| AC15 | S5, S15 | `run-executor-parallel.test.ts` › all agents enter LLM before any release; S15 measurement |
| AC16 | S2, S4, S6 | `multi-agent.it.test.ts` › agent runs share `multi_agent_run_id`, detail after reload |
| AC17 | S4, S5, S6, S7, S13 | `MultiAgentResultsView.test.tsx` › status texts + `run_done` flips Running → Done; `multi-agent-live.test.tsx` › one stream, refetch per `run_done`; `multi-agent.it.test.ts` › SSE `run_done` frames, reaped reason |
| AC18 | S8, S13 | `MultiAgentResultsView.test.tsx` › View trace opens Live log for running agent |
| AC19 | S5, S15 | `run-executor-parallel.test.ts` › per-run trace log and stats |
| AC20 | S3, S5, S6 | `multi-agent-policies.test.ts` › same file+overlap+category grouped; `multi-agent.it.test.ts` › one issue for two agents |
| AC21 | S6, S13 | `MultiAgentResultsView.test.tsx` › All findings opens each original unchanged |
| AC22 | S1, S2, S4, S6 | `multi-agent.it.test.ts` › reviews/runs carry agent, run, multi-agent run ids |
| AC23 | S8, S13 | `helpers.test.ts` (results) › alsoFoundBy; `FindingCard.test.tsx` › extra renders |
| AC24 | S3, S14 | `multi-agent-policies.test.ts` › verdicts; `DisagreementBlock.test.tsx` › row per issue, agents of the run only |
| AC25 | S3, S14 | `DisagreementBlock.test.tsx` › toggle filters to conflicts |
| AC26 | S3, S14 | `DisagreementBlock.test.tsx` › < 2 done message |
| AC27 | S13 | `MultiAgentResultsView.test.tsx` › column content |
| AC28 | S13 | `MultiAgentResultsView.test.tsx` › tab labels + summary card |
| AC29 | S8, S13 | `MultiAgentResultsView.test.tsx` › expanded card actions, no Learn/Reply |
| AC30 | S3, S13 | `multi-agent-policies.test.ts` › totals/partial; `MultiAgentResultsView.test.tsx` › header line |
| AC31 | S10, S12 | `RunReviewDropdown.test.tsx` › no agents link; `ConfigureRunView.test.tsx` › no agents link |
| AC32 | S3 | `multi-agent-policies.test.ts` › most shared lines, tie nearest start |
| AC33 | S13 | `MultiAgentResultsView.test.tsx` › All findings first tab |
| AC34 | S5, S6, S7, S13 | `reviews-multi-agent.test.ts` › siblings stamped; `multi-agent.it.test.ts` › accept one → both accepted |
| AC35 | S2, S4, S6, S11, S13 | `multi-agent.it.test.ts` › rename keeps name, delete → agent_deleted; `ReviewRunAccordion.test.tsx` › "(deleted)" |
| AC36 | S10, S12 | `RunReviewDropdown.test.tsx` › disabled while pending |
| AC37 | S3, S4, S5, S6, S7, S10, S12 | `multi-agent.it.test.ts` › second POST → 409 with id; `RunReviewDropdown.test.tsx` › message + link |
| AC38 | S8, S10, S12, S13, S15 | `TruncatedName.test.tsx` › title + focus tooltip; S15 browser check |
| AC39 | S13, S15 | `MultiAgentResultsView.test.tsx` › overflow style; S15 browser check with 10 agents |
| AC40 | S1, S4, S11 | `RunHistory.test.tsx` › link for grouped runs only |

NFR / UT coverage: NFR1 S6 (SSE route it test) + S7 (`multi-agent-live.test.tsx`) + S13 + S15 (timed browser check) · NFR2 S3 (no LLM in domain) + S5 · NFR3 S5 · NFR4 S15 · NFR5 S10, S12–S14 + S15 · NFR6 S14 + S15 · NFR7 S8, S10, S11 (existing PR-page tests stay green) · NFR8 S9 · NFR9 S6 + S15 · UT1 S8, S13 · UT2 S7, S12, S13 · UT3 S13 · UT4 S8 · UT5 S3, S5.

## 6. Execution mode

**multi-agent** — chosen by the user (relayed by the main session, 2026-12-15), as recommended: size L, two packages that
only meet through the S1 contracts, and a client side that splits cleanly by folder.

| Stream | Steps | Agent | Packages / files owned | Depends on | Runs in parallel with |
|--------|-------|-------|------------------------|------------|-----------------------|
| W1 | S1 | implementer | `server/src/vendor/shared/**`, `client/src/vendor/shared/**` | — | — (first) |
| W2 | S2–S6 | implementer | `server/src/db/**`, `server/src/modules/reviews/**`, `server/src/platform/errors.ts`, `server/test/{multi-agent*,run-executor-parallel,reviews-multi-agent,reviews-service}.test.ts`, `server/README.md` | W1 | W3, then W4/W5 |
| W3 | S7–S9 | implementer | `client/src/lib/multi-agent*`, `client/src/lib/hooks/multi-agent*` (incl. `multi-agent-live.test.tsx`), `client/src/lib/hooks/parse-run-done-event*`, `client/src/components/{finding-card,run-trace-drawer,truncated-name}/**`, the moved-from folders + `FindingsPanel`, `DiffTab`, `PrDetailView` (imports), `client/messages/en/**`, `client/src/vendor/ui/nav.ts` | W1 | W2 |
| W4 | S10–S11 | implementer | `…/pulls/[number]/_components/{RunReviewDropdown,RunHistory,FindingsTab,ReviewRunAccordion}/**` | W3 | W2, W5 |
| W5 | S12–S14 | implementer | `client/src/app/repos/[repoId]/multi-agent/**`, `client/README.md` | W3 | W2, W4 |

Join point: after ALL streams report DONE — the full Verification table runs once, here and nowhere earlier; then S15 (main session).
Then (/run-plan): architecture-reviewer with fix rounds, then plan-verifier; test-writer gap-fill only after the join point.

Notes: client tests mock fetch, so W4/W5 do not need W2's server. W5 is 3 steps / ~25 files (within the ≤ 5 steps, ≤ 25 files
guideline); if it grows, split S14 into its own stream after S13. If the user picks **single-agent**: one implementer runs
S1–S14 in order, every stream column reads W1, and S15 stays with the main session.

## 7. Risks & open points

- **Q1** Execution mode — resolved 2026-12-15: multi-agent (user's answer via the main session).
- **R8** The multiplexed status stream (P6) depends on the in-memory RunBus: after a server restart the open stream drops; the client refetches, the reaper has marked orphaned runs failed, and the reopened stream emits them as settled at once (E7). If an agent run is `running` in the DB but no live process owns it (only possible between a crash and the next boot), the stream would wait — bounded by the client's 3 reopens and by the reaper on the next start.
- **R1** Parallel execution (P7, confirmed "parallel everywhere" by the user) changes every review run (also the single-agent `POST /pulls/:id/review` path used by MCP) and fires N LLM calls at once — provider rate limits (429) may fail runs that used to pass sequentially. Mitigation: per-agent failure isolation already covers it (AC14); if S15 shows 429s with ≥ 5 agents, add a concurrency cap as a follow-up (not required by the spec).
- **R2** The advisory lock key `hashtext(pr_id)` can collide between PRs (int4 hash) — a collision only serialises two starts briefly, never refuses wrongly (the active check is by `pr_id`). Accepted.
- **R3** Promoting `FindingCard`/`RunTraceDrawer` keeps their own `useTranslations` namespaces (P3) — a shared component owning a namespace is a known smell (client INSIGHTS 2026-11-20); every consumer test must wrap `prReview`, `runs`, `evalCases`. A text-as-props refactor is left for later.
- **R4** Two display points the spec does not state, implemented as assumptions (§3): the verdict of a still-running agent in "WHERE AGENTS DISAGREE" shows "Running", and the header time while running shows the elapsed time (unknown for an interrupted run). If the product wants otherwise, spec-creator should add them; not blocking.
- **R5** Accept/Dismiss propagation (AC34) also applies when the click happens on the PR page, because the finding is the same row (E22). This changes PR-page behaviour for grouped findings only; NFR7 does not list finding actions. Call it out in the PR description.
- **R6** `contracts/observability.ts` keeps unused A5 placeholders (`MultiAgentRun`, `AgentColumn`, `Conflict`) and `client/messages/en/runs.json` `page.*` keeps legacy multi-agent strings ("fan-out via p-queue") — confusing next to the new contracts (P5). Cleanup is out of scope.
- **R7** The PR page's "Run all enabled agents" and single-agent menu items disappear (replaced by the picker per AC1); the MCP `run_agent_on_pr` tool still uses `POST /pulls/:id/review` and is unaffected.
- Not in this plan: requirements (spec-creator) · architecture and security review (separate agents) · the design's "Configure run" button on the results page (no AC) · Memory / Agent Performance / CI Runs sidebar items from the design (not requested) · Learn, Reply to author, fan-out via worktrees (Non-goals) · Export to CI and per-agent statistics (separate features).

# Export a review agent to CI (GitHub Actions) — implementation plan

Status: in progress (S1–S14 done) · Execution: multi-agent (W1–W7, chosen by the user 2026-12-15) · Spec: docs/features/ci-export/spec.md (Spec ID ci-export, approved 2026-12-15, uncommitted — untracked in the working tree at d502e70) · Size: L (48 ACs, 3 packages, new server module + migration + GitHub adapter surface + runner changes + 2 client screens and a 4-step wizard) · Packages: server, client, agent-runner (reviewer-core reused unchanged) · Branch: export-to-ci · Base commit: d502e70 · Date: 2026-12-15

The user answered through the main session on 2026-12-15: execution mode multi-agent (Q1), P1–P3 adopted (Q2).
No spec change is needed; every AC is plannable.

## 1. Plannability check

| ID | Requirement (short quote) | Verdict | Evidence / note |
|----|---------------------------|---------|-----------------|
| AC1 | "Add to CI" / "Add repository" opens "Export to CI", 4 steps, Target active | plannable | `client/src/vendor/ui/ExportWizardSteps.tsx`, `kit/Modal.tsx`; design/6.png, 7.png |
| AC2 | only implemented targets; GitHub Actions alone, "recommended", preselected | plannable | |
| AC3 | Continue disabled until a repo is chosen; repos from the workspace's imported repos | plannable | `useRepos` (`client/src/lib/hooks/core.ts:93`) |
| AC4 | exact FILES TO CREATE list; runner shows only version and size | plannable | runner bundle read from `agent-runner/dist/index.js` (§3) |
| AC5 | only the workflow is "editable" | plannable | |
| AC6 | manifest carries name, OpenRouter model, prompt, skills, strategy, Fail CI on, version; runner accepts it | plannable | `AgentManifest` lacks `version` → added in S1 (`server/src/vendor/shared/contracts/eval-ci.ts:73`) |
| AC7 | invalid YAML / forbidden trigger / extra permission → Continue disabled, line + rule named | plannable | server has no YAML parser → `yaml` dependency (§3) |
| AC8 | "Post results as" 3 options; runner publishes in the chosen way | plannable | runner already reads `DEVDIGEST_POST_AS` (`agent-runner/src/index.ts:25`); agent-runner INSIGHTS 2026-07-08 Open Question → closed by the workflow env var (§3) |
| AC9 | triggers opened+synchronize default, reopened off; Continue disabled with none | plannable | |
| AC10 | secrets list + blocking hint | plannable | design/9.png |
| AC11 | Configure change after manual edit → confirm "Replace your manual edits…" | plannable | |
| AC12 | Install offers PR (default, recommended) and zip | plannable | design/10.png |
| AC13 | commit to `devdigest/ci`, PR "Add DevDigest CI review" vs default branch, "View pull request" | plannable | `GitHubClient.commitFiles/openPullRequest` exist (`server/src/vendor/shared/adapters.ts:170-178`) |
| AC14 | open `devdigest/ci` PR → update it, no second PR | plannable | `findOpenPr` exists; returns no number yet → S1 |
| AC15 | PR failure → stay on Install, reason (missing permission named), zip offered | plannable | |
| AC16 | zip with same files/paths/contents as the PR | plannable | `fflate` already a server dep (`server/package.json:34`) |
| AC17 | CI tab lists installation: GitHub Actions, version, "PR open" / "Manual — awaiting first run" | plannable | `ci_installations` table exists, needs columns (S3) |
| AC18 | workflow starts only on chosen `pull_request` types | plannable | |
| AC19 | token permissions ≤ `contents: read` + `pull-requests: write`; drop write with "None" | plannable | reading of "None": `pull-requests: read` stays so the runner can fetch the diff of a private repo (assumed, §3) |
| AC20 | `OPENROUTER_API_KEY` only from Actions secrets, only in the review step | plannable | |
| AC21 | fork PR → skip, success, exact log line | plannable | |
| AC22 | bundled runner; every external action pinned to a full SHA | plannable | R1: SHAs must be resolved by the implementer |
| AC23 | runner, manifest, skills from the base branch; PR only as diff | plannable | checkout `ref: base.sha` (§3) |
| AC24 | result file and log contain no secret value | plannable | |
| AC25 | same grounded review, publish per AC8 | plannable | `agent-runner/src/run.ts:118` already calls `reviewPullRequest` |
| AC26 | check fails iff a finding ≥ Fail CI on; verdict from findings | plannable | `run.ts:132-138` already deterministic; S2 adds the verdict to the result file |
| AC27 | runner can't complete → check fails, nothing posted, reason logged without secrets | plannable | hard-fail path exists (`run.ts:167`); key check + redaction added in S2 |
| AC28 | studio records a result only when it fetched it itself from an installed repo's run | plannable | |
| AC29 | format / >1 MB / repo, PR, SHA, agent mismatch → discard, "Last result rejected: <reason>" | plannable | `CiResultArtifact` lacks repo/SHA/verdict/versions → S1 |
| AC30 | accepted result recorded once in agent run history as CI run with listed attributes | plannable | `agent_runs.source` enum has `'ci'` (`server/src/db/schema/runs.ts:27`) |
| AC31 | CI Runs page columns + "View job" | plannable | status of AC39 rows shown in an extra Status column (assumed, §3) |
| AC32 | empty state texts | plannable | keys exist in `client/messages/en/ci.json` (`runs.emptyTitle/emptyBody`) |
| AC33 | CI tab heading, "Active in N repos", buttons, rows, "Add repository" row | plannable | design/7.png |
| AC34 | export PR merged → Active, closed → PR closed; Manual + first result → Active | plannable | |
| AC35 | Fail CI on select on the CI tab | plannable | reuses `useUpdateAgent` (`client/src/lib/hooks/agents.ts:79`) |
| AC36 | "Outdated — exported vN, current vM" while version or Fail CI on differ | plannable | |
| AC37 | "Update CI config" → wizard prefilled with repo and last choices; Install updates branch/PR | plannable | |
| AC38 | 20 most recent CI runs on the tab | plannable | |
| AC39 | failed/cancelled run without result → listed with "—" and job link | plannable | |
| AC40 | non-OpenRouter provider → Preview shows OpenRouter id | plannable | mapping location decided in §3 / P2 |
| AC41 | no OpenRouter id → Continue disabled on Target, exact message | plannable | |
| AC42 | repo runs another agent → confirm, export removes its files, "Replaced by <agent>" after merge | plannable | runner accepts exactly one manifest (`agent-runner/src/manifest.ts:43`) |
| AC43 | base branch without runner → skip, success, exact log line | plannable | |
| AC44 | `OPENROUTER_API_KEY` set / not set / unknown from secret names only | plannable | |
| AC45 | unpinned action in edited workflow → warning, Continue enabled | plannable | |
| AC46 | exact required-check name + Copy | plannable | |
| AC47 | CI runs not in a PR's run history | plannable | PR history filters `agent_runs.pr_id` (`server/src/modules/reviews/infrastructure/queries/run.repo.ts:27,49`, `pulls.repository.ts:189`) → CI rows keep `pr_id` NULL |
| AC48 | public repo → warning on Install | plannable | |
| NFR1 | 0 secret values anywhere | plannable | |
| NFR2 | 0 PR-controlled values in `run:` lines / expressions | plannable | |
| NFR3 | Preview ≤ 3 s with 20 skills | plannable | no GitHub call in Preview (§3) |
| NFR4 | Refresh ≤ 10 s for 10 repos; auto-refresh ≤ 5 min | plannable | |
| NFR5 | cost in USD, "—" when unknown | plannable | `client/src/lib/format-cost.ts` |
| NFR6 | first 50 of 10,000 runs ≤ 2 s, pages of 50 | plannable | |
| NFR7 | keyboard, focus trap, step announcement, focus return | plannable | `Modal` has no trap (`kit/Modal.tsx`); client INSIGHTS 2026-12-04 (no user-event) → browser check at the join point |
| NFR8 | status as text, contrast ≥ 4.5:1 | plannable | |
| NFR9 | all texts from locale files | plannable | only `client/messages/en/` exists |
| NFR10 | rejection log line: repo, run id, reason, 0 content bytes | plannable | |
| NFR11 | one shared manifest definition | plannable | `AgentManifest` in `vendor/shared` is already read by the runner |
| NFR12 | GitHub unreachable → keep runs, "Could not reach GitHub — showing runs up to <time>" | plannable | first-run time defined in §3 |
| UT1–UT7 | untrusted diff, PR text, result file, edited workflow, model output, repo choice, `.devdigest/` in head | plannable | covered by S2, S5, S6, S11–S14 |

No item is conflicting, infeasible or blocked. "Spec changes needed": none.

## 2. Recommendations

| ID | Recommendation | ACs | Why | Impact / cost | Decision |
|----|----------------|-----|-----|---------------|----------|
| P1 | Count only `source='local'` runs in the skills pull-frequency stats (`server/src/modules/skills/infrastructure/skills-stats.reader.ts:113-118`) | AC30 | CI runs go into `agent_runs` (AC30) but never write `run_skills`, so every CI run would lower each linked skill's "pulled in N% of runs" | 1 line + 1 integration case in S8; touches the skills module | adopted (in S8) — user, 2026-12-15 |
| P2 | Map non-OpenRouter models with a static table in the ci domain (`openai/<id>` for the OpenAI ids in `server/src/adapters/llm/pricing.ts`, explicit entries for Anthropic ids) instead of a live OpenRouter catalog lookup | AC40, AC41, NFR3 | deterministic, testable, no key or network in Preview (NFR3) | a new OpenAI/Anthropic model needs a table entry, otherwise AC41 blocks it | adopted (in S5) — user, 2026-12-15 |
| P3 | Add a "CI Runs" item to the sidebar (`client/src/vendor/ui/nav.ts` NAV, vendored change noted) | AC31, AC32 | `/ci-runs` is mapped in `app-shell/helpers.ts:38` but NAV has no item, so the page is unreachable except by URL; design/7.png shows "CI Runs" in the sidebar (client INSIGHTS 2026-11-26) | 1 NAV entry in S11 | adopted (in S11) — user, 2026-12-15 |
| P4 | Add an agent-runner workflow to the `pr-self-review.yml` gate | AC24–AC27 | runner tests run nowhere in CI today | tooling change, not asked by the spec | rejected (out of scope — follow-up tooling plan, R6) |

## 3. Decisions (how)

| Topic | Decision |
|-------|----------|
| Server module | New onion module `server/src/modules/ci/` (`domain/ application/ infrastructure/ http/ index.ts`), registered in `modules/index.ts`. Reads agents and skills through narrow ports built in `platform/ci-adapters.ts` (same pattern as `platform/eval-adapters.ts`); reads imported repos with its own read-only reader over `repos` (no cross-module import). |
| Result-file format (AC29, AC30) | `CiResultArtifact` v1 (`server/src/vendor/shared/contracts/eval-ci.ts`): `schema_version: 1`, `repository` ("owner/name"), `pr_number` (int, required), `commit_sha` (40-hex), `agent` (manifest name), `agent_version` (int), `model`, `runner_version`, `verdict` (`APPROVE`/`REQUEST_CHANGES`/`COMMENT`, from the deterministic payload), `blockers`, `findings_count`, `critical`, `warning`, `suggestion`, `cost_usd` (nullable), `duration_ms`. `.strict()`: unknown keys fail the format. No secret field exists in the schema. |
| Runner version | Single source = `agent-runner/package.json` `version` (bumped to `1.0.0`). The runner imports it (`resolveJsonModule`, ncc inlines JSON); the server's runner-bundle adapter reads the same `package.json` next to `dist/index.js`. |
| Runner bundle in the export | Server adapter `src/adapters/runner-bundle/` reads `<CI_RUNNER_DIR>/dist/index.js` (+ `package.json`), default `CI_RUNNER_DIR=../agent-runner` (new optional env in `platform/config.ts`). Bytes cached in memory after the first read. Missing bundle → domain error `ci_runner_bundle_missing` (409, message "Build the CI runner: cd agent-runner && pnpm build"). |
| "Post results as" → runner (AC8) | Workflow env `DEVDIGEST_POST_AS: <github_review|pr_comment|none>` on the review step (runner reads it today). Not added to `AgentManifest`: post_as also decides the token permissions (AC19), so both live in the one generated file. The runner now rejects an unknown value with a hard fail (no silent default). |
| Base-branch files (AC23, AC43) | Workflow job: `actions/checkout@<sha>` with `ref: ${{ github.event.pull_request.base.sha }}`, `persist-credentials: false`. Step `installed` tests `-f .devdigest/runner/index.js` and sets an output; when false it echoes "DevDigest review skipped: not installed on the base branch yet" and later steps are skipped by `if:`. The runner fetches the PR diff through the API (`GITHUB_TOKEN`), so PR content reaches it only as diff data. |
| Fork PRs (AC21) | Step `if: github.event.pull_request.head.repo.full_name != github.repository` → `run: echo "DevDigest review skipped: secrets are not available to fork PRs"`; every review step has `if: github.event.pull_request.head.repo.full_name == github.repository && steps.installed.outputs.ok == 'true'`. Job ends green. Not `head.repo.fork`: that flag is true for every PR when the target repo is itself a fork (fixed 2026-12-16 after the demo on a forked repo). |
| NFR2 | No `${{ }}` inside any `run:` script; the only expressions are in `if:`, `with: ref:`, `concurrency:` (PR number) and step `env:` (`secrets.OPENROUTER_API_KEY`, `github.token`). Title/body/branch name are read by the runner from `GITHUB_EVENT_PATH` only. A domain test asserts this on the generated text. |
| Permissions (AC19) | Job-level `permissions: { contents: read, pull-requests: write }`; with "None" `pull-requests: read` (assumed — reading the PR diff of a private repo needs it; it is within "no permission beyond"). |
| Check name (AC46) | Job id `review`, job `name: devdigest-review` → required-check name `devdigest-review`. One domain constant `CI_CHECK_NAME`; the target-check route returns it, so UI and generator cannot drift. Workflow name `DevDigest review`, file `.github/workflows/devdigest-review.yml`. |
| Pinned actions (AC22) | Domain constant `PINNED_ACTIONS` = `actions/checkout`, `actions/setup-node` (node 22), `actions/upload-artifact`, each `owner/repo@<40-hex sha> # vX.Y.Z`. Implementer resolves the SHAs from GitHub tags (`gh api repos/actions/checkout/git/ref/tags/v4.2.2` etc.) — R1. |
| Result upload | Step `actions/upload-artifact` with `name: devdigest-result`, `path: devdigest-result.json`, `if-no-files-found: ignore`, `retention-days: 30`, `if: always() && steps.review.outcome != 'skipped'` (gate-failed runs still upload). `concurrency: devdigest-review-<PR number>` with `cancel-in-progress: true`. |
| How the studio fetches runs (AC28, AC39, NFR4, NFR12) | `CiSyncService.sync(workspaceId, { agentId? })`, called by `POST /ci/sync`. Per installation (states pr_open, active, manual; up to 10 repos in parallel, 8 s timeout per GitHub call): (1) refresh export-PR state; (2) `GET /repos/{o}/{r}/actions/workflows/devdigest-review.yml/runs?event=pull_request&status=completed&created>=<ingest_after>` (≤ 50 runs per sync, oldest first); (3) skip run ids already in `ci_runs`; (4) per run: `GET …/runs/{id}/artifacts?name=devdigest-result` → `size_in_bytes > 1 MB` rejects without download, else download the zip, unzip with fflate (entry > 1 MB rejects), parse JSON; (5) job link from `GET …/runs/{id}/attempts/{n}/jobs` (job named `devdigest-review`, fallback run `html_url`). Only the studio's own token is used (AC28). |
| Run classification | `conclusion` success/failure + artifact → match (AC29) → record (AC30). failure/cancelled/timed_out without artifact → record status `failed` / `cancelled` (AC39). success without artifact (fork skip, AC43 skip) → not recorded. `ingest_after` per installation advances past every processed run, so a run is fetched once. |
| Matching (AC29) | Accept only when: result parses (v1 strict); `repository` equals the installation repo and `run.repository.full_name` (case-insensitive); `pr_number` ∈ `run.pull_requests[].number`; `commit_sha` = `run.head_sha`; `agent` = installation `exported_agent_name`. Reasons: `format`, `too_large`, `repository_mismatch`, `pr_mismatch`, `commit_mismatch`, `agent_mismatch`. Rejection: no `ci_runs`/`agent_runs` row, `last_rejection_reason/at` on the installation, one log line `{event:'ci.result.rejected', repo, workflowRunId, reason}` (NFR10). Cleared by the next accepted result. |
| Storage (AC30, AC39, NFR6) | Accepted/failed/cancelled run = one `agent_runs` row (`source='ci'`, `agent_id`, `pr_id` NULL, provider `openrouter`, model, `cost_usd`, `duration_ms`, `findings_count`, `blockers`, status `done`/`failed`/`cancelled`) + one `ci_runs` row (workspace, installation, `agent_run_id`, repo, `pr_number`, `commit_sha`, `workflow_run_id`, `run_attempt`, `github_url` = job link, verdict, severity counts, agent/runner version, `ran_at` = run completion). Both in one transaction; unique `(repo, workflow_run_id, run_attempt)` makes a second fetch a no-op (E14). Existing unused `ci_runs.findings_count/cost_usd/source` stay NULL (R5). |
| AC47 | CI `agent_runs` rows always have `pr_id` NULL; the PR history and PR feed queries are not changed. Integration test proves it. |
| Installation states | Stored `state`: `pr_open`, `pr_closed`, `manual`, `active`, `replaced`. Derived on read (domain policy): `outdated` = `active` and (`exported_version` ≠ agent.version or `exported_fail_on` ≠ agent.ci_fail_on). One row per (agent, repo) (unique), updated by re-export. "Active in N" = active + outdated. |
| Export PR merged/closed (AC34) | Installation stores `pr_number`, `pr_url`. Sync calls new `GitHubClient.getPullState` for `pr_open` rows: merged → `active` (+ `activated_at`), closed → `pr_closed`. When an installation becomes `active`, every other agent's installation on the same repo in pr_open/active/manual becomes `replaced` with `replaced_by_agent_id` (AC42). Manual + first accepted result → `active`. CI tab load runs `POST /ci/sync { agent_id }` once. |
| Install via PR (AC13, AC14, AC42) | The `devdigest/ci` branch is rebuilt on the default-branch head every time (`commitFiles` with new `resetToBase: true`, force update) so the PR diff is exactly the export. Deletions (`deletePaths`): every `.devdigest/agents/*` and `.devdigest/skills/*` path on the default branch that the new export does not write (removes the replaced agent's files). Then `findOpenPr('devdigest/ci')` → reuse, else `openPullRequest` (title "Add DevDigest CI review", base = repo default branch from GitHub, E6). |
| Another agent in the repo (AC42) | Target check reports `other_agent` from (a) another agent's installation on that repo in pr_open/active/outdated/manual, else (b) a manifest on the default branch (`contents/.devdigest/agents`, name read from the YAML, rendered as plain text). Install without `confirm_replace: true` while one exists → 409 `ci_replace_not_confirmed`. |
| Install failure reasons (AC15) | `platform/ci-adapters.ts` maps: `ConfigError` from `container.github()` → `no_token`; 403/404 whose GitHub message mentions `workflow` → `workflow_permission`; other 403 → `contents_permission`; 404 on repo → `repo_unreachable`; 403/429 with rate-limit headers → `rate_limited`; network/timeout → `repo_unreachable`. Domain error `ci_install_failed` (502) with `details.reason`. Client shows the reason text and the zip option. |
| Zip (AC16) | `POST /agents/:id/ci/zip` returns `application/zip` (Content-Disposition `devdigest-ci-<repo>.zip`) built from the same `CiFileSet` as the PR, and upserts the installation as `manual` (AC17). The deletions of AC42 cannot be expressed in a zip; the Install step shows the replace warning already confirmed on Target. |
| Secret status (AC44) | New `GitHubClient.listActionsSecretNames` (`GET /repos/{o}/{r}/actions/secrets`, names only; 403/404 → `null` = unknown). Values are never requested — GitHub has no API that returns them. |
| Visibility (AC48) | New `GitHubClient.getRepoInfo` → `{ defaultBranch, visibility }`. GitHub unreachable during target check → visibility `unknown`, no warning (assumed). |
| Model mapping (AC40, AC41) | `ci/domain/model-map.ts` `toOpenRouterId(provider, model): string | null` — openrouter → model as-is; openai → `openai/<model>` for ids in a static set; anthropic → static table (P2). Preview manifest shows the mapped id. |
| Workflow safety check (AC7, AC45, UT4) | `YamlCodec` port (adapter `src/adapters/yaml/` over the `yaml` package with `LineCounter`) returns `{ ok: false, line, message }` or `{ ok: true, value, lineOf(path) }`; pure domain `checkWorkflow(doc)` returns `errors[]` (`invalid_yaml`, `forbidden_trigger`, `permission_too_broad`, `permissions_missing`) and `warnings[]` (`unpinned_action`), each with a line. A missing top-level `permissions:` is an error (default token rights may be write-all) (assumed). Exposed as `POST /ci/workflow/check`; Install re-runs it and answers 422 `ci_workflow_unsafe` on errors. |
| Wizard data flow | `GET /agents/:id/ci/target?repo_id=` (model id, repo visibility/default branch, other agent, secret status, check name) on repo pick; `POST /agents/:id/ci/preview` (files; runner = version + size only; no GitHub call → NFR3); `POST /ci/workflow/check` debounced 400 ms on edits; `POST /agents/:id/ci/install` (method `pr`) / `POST /agents/:id/ci/zip`. The client sends the workflow text only when the user edited it; otherwise the server renders it from the choices. Repo is sent as `repo_id` of an imported repo (UT6). |
| AC11 | Client state keeps `workflowEdited`. A Configure change while edited opens the confirm; on confirm the preview is re-requested and the edit flag cleared; on cancel the option change is reverted. |
| Prefill (AC37) | Installation stores `choices` jsonb `{ triggers, post_as, install_method, workflow_override | null }`; `GET /agents/:id/ci` returns it; "Update CI config" on a row opens the wizard with repo + choices. The header "Update CI config" button opens it for the first installation whose display state is `outdated` (else the first row). |
| CI Runs page (AC31, AC39, NFR5, NFR6) | Columns: repository, pull request, agent, verdict, findings, cost, duration, status, "View job". Status column (assumed — AC39 needs "Failed"/"Cancelled" shown and AC31 has no column for it) shows Completed / Failed / Cancelled; verdict/findings/cost show "—" for failed/cancelled. Keyset pagination `(ran_at desc, id desc)`, 50 per page, "Load more". Strings rendered as plain text (UT3, UT5). |
| Auto-refresh (NFR4) | Page and CI tab call `POST /ci/sync` on mount, on "Refresh", and every 120 s while mounted (interval in a page-local hook), then invalidate the list query. |
| NFR12 first run | `GET /ci/runs` returns `sync: { unreachable, failure, up_to }` from stored installation state (`last_sync_error` holds the failure reason code — 401/403 → `permission`, 404 → `not_found`, 429/rate limit → `rate_limited`, no token → `no_token`, network/timeout/5xx → `unreachable`; the most actionable one across repos is shown — `last_synced_at`). `up_to` = latest successful sync; if none ever, the earliest installation `exported_at` (assumed — no earlier record exists). |
| Rejection reason text (AC29) | Shown on the installation row: "Last result rejected: <reason text>" with one i18n string per reason code. |
| Legacy contract DTOs | The unused "Export-to-CI + CI Runs" DTOs in `eval-ci.ts` (`CiExportInput`, `CiInstallation`, `CiExport`, `CiRunStatus`, `CiRun`, `CiFile`) are removed (grep: no consumer in server, client, mcp, e2e, agent-runner) and replaced by `contracts/ci-export.ts` (zod-only imports). `CiTarget` stays. |
| Server YAML | Add `yaml` (^2.6, same as agent-runner) to server dependencies with the global pnpm (server INSIGHTS 2026-11-24). Used by the yaml adapter and the manifest codec only. |
| Focus management (NFR7) | Route-local hook `ExportWizard/hooks/useDialogFocus.ts` (trap Tab/Shift+Tab, Escape closes, focus first field on open, return focus to the opener). `Modal` (vendored) is not changed. Step announced via an `aria-live="polite"` text "Step 2 of 4, Preview" from i18n. |

## 4. Design

```
client CiTab ──┐                         client /ci-runs page
  ExportWizard │  lib/hooks/ci.ts ── lib/api.ts ──► Fastify /agents/:id/ci*, /ci/*
               ▼
server modules/ci/http/routes.ts → application (CiExportService · CiSyncService · CiQueryService)
   domain: model-map · files (manifest input, workflow text) · workflow-safety · result-match · states
   ports: CiInstallationsRepo · CiRunsRepo · CiAgentSource · CiRepoSource · CiGitHub · YamlCodec · ManifestCodec · ZipWriter · RunnerBundle · Clock · CiLog
   infrastructure: Drizzle repos (ci_installations, ci_runs + agent_runs in one tx), repo reader, manifest codec (AgentManifest + yaml)
   platform/ci-adapters.ts: agent/skill readers, CiGitHub over container.github() with error → reason mapping
   adapters: github/octokit.ts (+ new methods), yaml/, runner-bundle/, archive/ (zip)

target repo Actions: checkout(base sha) → installed? → fork? → setup-node → node .devdigest/runner/index.js → upload devdigest-result
studio sync: list runs → artifact zip → CiResultArtifact v1 → match → agent_runs(source=ci, pr_id NULL) + ci_runs
```

Why: a pull channel keeps the API local-only (server CLAUDE.md, spec Non-goal). Rejected: a push endpoint
(spec non-goal); post_as in the manifest (permissions must follow it in the workflow anyway); reusing
`ci_runs` alone without `agent_runs` (AC30 says the agent's run history); validating YAML in the client
(would add a second YAML dependency; the server must re-validate on Install anyway).

### API and contracts
Designed here from the spec's ACs and Workflow diagrams — the spec has none of this. All DTOs in
`server/src/vendor/shared/contracts/ci-export.ts` (copied to the client). Errors use the house body
`{ error: { code, message, details } }` (server INSIGHTS 2026-11-26).

| Interface | Kind | Shape (fields, errors) | Producer → consumer | Covers |
|-----------|------|------------------------|---------------------|--------|
| `GET /agents/:id/ci` | route | `AgentCiView { agent: { id, name, version, ci_fail_on }, active_count, installations: CiInstallationView[], recent_runs: CiRunView[] (≤20) }`; `CiInstallationView { id, repo, repo_id, target: 'gha', state: 'pr_open'|'pr_closed'|'manual'|'active'|'outdated'|'replaced', exported_version, current_version, exported_fail_on, replaced_by_agent_name, pr_url, last_run: { status, verdict, ran_at } | null, last_rejection: { reason, at } | null, choices }`; 404 `agent_not_found` | server → client CiTab | AC17, AC29, AC33, AC34, AC36–AC38, AC42 |
| `GET /agents/:id/ci/target?repo_id=` | route | `CiTargetCheck { repo: { id, full_name, default_branch, visibility: 'public'|'private'|'internal'|'unknown' }, model: { provider, model, openrouter_id: string|null }, other_agent: { name, source: 'installation'|'default_branch' } | null, secrets: { OPENROUTER_API_KEY: 'set'|'not_set'|'unknown' }, check_name }`; 404 `repo_not_found` | server → wizard | AC3, AC41, AC42, AC44, AC46, AC48 |
| `POST /agents/:id/ci/preview` | route | body `CiPreviewRequest { repo_id, triggers: ('opened'|'synchronize'|'reopened')[] (≥1), post_as }` → `CiPreview { files: CiPreviewFile[] }`, `CiPreviewFile { path, kind: 'manifest'|'skill'|'memory'|'runner'|'workflow', editable, contents: string|null, size_bytes, runner_version: string|null }`; 409 `ci_model_not_on_openrouter`, `ci_runner_bundle_missing` | server → wizard | AC4–AC6, AC40, NFR3 |
| `POST /ci/workflow/check` | route | body `{ workflow: string (≤ 64 KB) }` → `CiWorkflowCheck { errors: { line, rule }[], warnings: { line, rule }[] }` | server → wizard | AC7, AC45, UT4 |
| `POST /agents/:id/ci/install` | route | body `CiInstallRequest { repo_id, triggers, post_as, workflow?: string, confirm_replace: boolean }` → `CiInstallResult { installation: CiInstallationView, pr_url, pr_number, updated_existing_pr: boolean }`; 409 `ci_replace_not_confirmed`, `ci_model_not_on_openrouter`; 422 `ci_workflow_unsafe`; 502 `ci_install_failed { reason: 'no_token'|'workflow_permission'|'contents_permission'|'repo_unreachable'|'rate_limited' }` | server → wizard | AC13–AC15, AC17, AC37, AC42 |
| `POST /agents/:id/ci/zip` | route | body = `CiInstallRequest` → `application/zip` bytes; same errors minus 502 | server → wizard | AC16, AC17 |
| `POST /ci/sync` | route | body `{ agent_id?: string }` → `CiSyncResult { synced_at, unreachable: boolean, failure: 'unreachable'|'rate_limited'|'permission'|'not_found'|'no_token'|null, recorded: number, rejected: number }` | server → CI Runs page, CiTab | AC28–AC30, AC34, AC39, NFR4, NFR12 |
| `GET /ci/runs?cursor=&limit=50` | route | `CiRunsPage { items: CiRunView[], next_cursor: string|null, sync: { unreachable, failure, up_to: string|null } }`; `CiRunView { id, repo, pr_number, agent_id, agent_name, status: 'completed'|'failed'|'cancelled', verdict: 'APPROVE'|'REQUEST_CHANGES'|'COMMENT'|null, findings: { total, critical, warning, suggestion } | null, cost_usd: number|null, duration_ms: number|null, ran_at, job_url }` | server → CI Runs page | AC31, AC32, AC39, NFR5, NFR6, NFR12 |
| `AgentManifest` (+ `version: int ≥ 1`) | Zod contract | written by studio, read by runner | server → agent-runner | AC6, NFR11 |
| `CiResultArtifact` v1 | Zod contract | §3 "Result-file format" | agent-runner → server | AC24, AC29, AC30 |
| `GitHubClient` additions (`vendor/shared/adapters.ts`) | port | `getRepoInfo`, `listActionsSecretNames`, `listDirectory`, `readTextFile`, `getPullState`, `listWorkflowRuns`, `getRunJobUrl`, `readRunArtifactFile(repo, runId, artifactName, fileName, maxBytes) → { kind: 'ok', text } | { kind: 'missing' } | { kind: 'too_large' }`; `findOpenPr` → `{ url, number }`; `openPullRequest` → `{ url, number }`; `CommitFilesPayload` + `deletePaths?: string[]`, `resetToBase?: boolean` | adapter → ci module | AC13–AC15, AC28, AC34, AC39, AC42, AC44, AC48 |
| Workflow → runner env | env contract | `OPENROUTER_API_KEY` (step env, secret), `GITHUB_TOKEN: ${{ github.token }}`, `DEVDIGEST_POST_AS`; runner reads head SHA from `GITHUB_EVENT_PATH` (`pull_request.head.sha`) | workflow → agent-runner | AC8, AC20, AC30 |

### Impact map
| Package | Ring / folder | File | New / Changed | Skills (implementer set) | Step | ACs | Stream |
|---------|---------------|------|---------------|--------------------------|------|-----|--------|
| server | vendor/shared | `server/src/vendor/shared/contracts/eval-ci.ts` | Changed | zod, typescript-expert | S1 | AC6, AC29, AC30 | W1 |
| server | vendor/shared | `server/src/vendor/shared/contracts/ci-export.ts` | New | zod, typescript-expert | S1 | AC4, AC31 … | W1 |
| server | vendor/shared | `server/src/vendor/shared/adapters.ts`, `index.ts` | Changed | zod, typescript-expert | S1 | AC13, AC28 … | W1 |
| client | vendor/shared | `client/src/vendor/shared/**` (copy) | Changed | — (sync) | S1 | same | W1 |
| server | test | `server/test/ci-contracts.test.ts` | New | typescript-expert | S1 | AC6, AC29 | W1 |
| agent-runner | src | `agent-runner/src/{artifact,context,run,index,version}.ts`, `package.json` | Changed / New (`version.ts`) | typescript-expert, zod | S2 | AC8, AC24–AC27, AC30 | W2 |
| agent-runner | src | `agent-runner/src/{run,manifest,artifact}.test.ts` | Changed / New | typescript-expert | S2 | same | W2 |
| server | db | `server/src/db/schema/ci.ts`, `server/src/db/migrations/0022_*.sql` + meta | Changed / New | drizzle-orm-patterns, postgresql-table-design, onion-architecture | S3 | AC17, AC30, AC34, AC36, NFR6 | W3 |
| server | adapters | `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts` | Changed | onion-architecture, typescript-expert | S4 | AC13–AC15, AC28, AC34, AC39, AC42, AC44, AC48 | W3 |
| server | adapters | `server/src/adapters/yaml/index.ts`, `server/src/adapters/runner-bundle/index.ts`, `server/src/adapters/archive/index.ts` | New / New / Changed | onion-architecture, typescript-expert | S4 | AC4, AC7, AC16 | W3 |
| server | platform | `server/src/platform/config.ts` | Changed | typescript-expert | S4 | AC4 | W3 |
| server | package | `server/package.json`, `server/pnpm-lock.yaml` (`yaml` dep) | Changed | — | S1 | AC6, AC7 | W1 |
| server | test | `server/test/github-octokit-ci.test.ts`, `server/test/ci-adapters-io.test.ts` | New | typescript-expert | S4 | same | W3 |
| server | domain | `server/src/modules/ci/domain/{types,errors,ports,model-map,files,workflow,workflow-safety,result-match,states}.ts` | New | onion-architecture, typescript-expert | S5 | AC2, AC4–AC7, AC18–AC23, AC29, AC33, AC36, AC40–AC43, AC45, AC46, NFR2 | W4 |
| server | test | `server/test/ci-domain-*.test.ts` | New | typescript-expert | S5 | same | W4 |
| server | application | `server/src/modules/ci/application/{ci-export,ci-sync,ci-query}.service.ts` | New | onion-architecture, typescript-expert | S6 | AC3, AC13–AC17, AC28–AC30, AC34, AC37, AC39, AC42, AC44, AC48, NFR1, NFR3, NFR4, NFR10, NFR12 | W4 |
| server | test | `server/test/ci-export-service.test.ts`, `server/test/ci-sync-service.test.ts` | New | typescript-expert | S6 | same | W4 |
| server | infrastructure | `server/src/modules/ci/infrastructure/{ci-installations.repository,ci-runs.repository,ci-repos.reader,manifest-codec,mappers}.ts` | New | onion-architecture, drizzle-orm-patterns, zod, typescript-expert | S7 | AC6, AC30, AC31, AC38, AC47, NFR6, NFR11 | W5 |
| server | platform | `server/src/platform/ci-adapters.ts` | New | onion-architecture, typescript-expert | S7 | AC15, AC28 | W5 |
| server | test | `server/test/ci-manifest-codec.test.ts`, `server/test/ci-adapters.test.ts`, `server/test/ci-repositories.it.test.ts` | New | typescript-expert | S7 | same | W5 |
| server | http | `server/src/modules/ci/http/{routes,schemas,presenter}.ts`, `server/src/modules/ci/index.ts` | New | onion-architecture, fastify-best-practices, zod, typescript-expert | S8 | AC1–AC48 (API) | W5 |
| server | platform / registry | `server/src/modules/index.ts`, `server/src/platform/errors.ts`, `server/src/platform/container.ts` | Changed | onion-architecture, fastify-best-practices | S8 | same | W5 |
| server | skills infra (P1) | `server/src/modules/skills/infrastructure/skills-stats.reader.ts` | Changed (P1, adopted) | drizzle-orm-patterns, onion-architecture | S8 | AC30 | W5 |
| server | test | `server/test/ci-routes.it.test.ts` | New | typescript-expert | S8 | AC13–AC17, AC28–AC31, AC39, AC47 | W5 |
| client | lib | `client/src/lib/api.ts`, `client/src/lib/hooks/ci.ts`, `client/src/lib/hooks/ci.test.tsx`, `client/src/lib/hooks/index.ts` | Changed / New | frontend-ui-architecture, react-best-practices, typescript-expert, react-testing-library | S9 | AC13, AC16, AC28, AC31, NFR4, NFR6 | W6 |
| client | messages | `client/messages/en/ci.json`, `client/messages/en/agents.json` | Changed | frontend-ui-architecture | S10 | NFR9 + all UI ACs | W6 |
| client | app route | `client/src/app/ci-runs/page.tsx`, `client/src/app/ci-runs/_components/CiRunsView/**` | New | frontend-ui-architecture, next-best-practices, react-best-practices, react-testing-library, typescript-expert | S11 | AC31, AC32, AC39, NFR4–NFR6, NFR8, NFR12 | W6 |
| client | vendor/ui | `client/src/vendor/ui/nav.ts` (vendored, P3) | Changed | typescript-expert | S11 | AC31 | W6 |
| client | agents route | `AgentEditor/{AgentEditor.tsx,constants.ts}`, `AgentEditor/_components/CiTab/**`, `ConfigTab/constants.ts` | Changed / New | frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert | S12 | AC1, AC17, AC29, AC33–AC38, AC42, NFR8 | W7 |
| client | agents route | `AgentEditor/_components/CiTab/_components/ExportWizard/**` (shell, TargetStep, PreviewStep) | New | same | S13 | AC1–AC7, AC37, AC40–AC42, AC45, NFR7 | W7 |
| client | agents route | `ExportWizard/_components/{ConfigureStep,InstallStep}/**` | New | same | S14 | AC8–AC16, AC44, AC46, AC48 | W7 |

All client paths above are under `client/src/app/agents/[id]/_components/` unless written in full.

### Constraints
- **C1** Contracts change in `server/src/vendor/shared` first, then `cp -R server/src/vendor/shared/. client/src/vendor/shared/`; byte-identical (`scripts/check-contracts.sh`). New `ci-export.ts` imports only `zod` so the client could import it as a value — source: root CLAUDE.md; root INSIGHTS 2026-12-04 (gating vendored contract imports); client INSIGHTS 2026-11-25.
- **C2** Client imports from `@devdigest/shared` are `import type` only; runtime values (trigger list, post_as options, fail-on values, reason codes) are mirrored locally, typed against the contract — source: client INSIGHTS 2026-11-20; skill frontend-ui-architecture.
- **C3** agent-runner preserves the reviewer-core invariants: `groundFindings` mandatory, `assemblePrompt`/`wrapUntrusted` reused, verdict/exit code only from `countBlockers`/`gateTriggered` — source: agent-runner/CLAUDE.md.
- **C4** agent-runner reads secrets from `process.env` only in `index.ts`; never logs them or writes them to the result file or a post — source: agent-runner/CLAUDE.md; spec NFR1.
- **C5** `@devdigest/shared` and reviewer-core stay aliased to raw sources; `pnpm build` must still produce a single `dist/index.js` with no runtime `@devdigest/*` import (`grep -c "^import\|require(" dist/index.js` = 0) — source: agent-runner INSIGHTS 2026-07-08 (What Works).
- **C6** agent-runner `pnpm typecheck` needs `reviewer-core/node_modules` installed (`cd reviewer-core && npm install`, gitignored) — source: agent-runner INSIGHTS 2026-07-08 (What Doesn't Work).
- **C7** Discriminate runner results on `artifact === null`, not on `error` truthiness — source: agent-runner INSIGHTS 2026-07-08 (Recurring Errors).
- **C8** Onion rings: domain pure (no npm import, `import type` from shared), application uses ports only (no zod, drizzle, fastify, adapters, platform), Drizzle only in infrastructure, SDK/library I/O in `src/adapters/**`, construction only in `index.ts` / `platform/container.ts` / `platform/ci-adapters.ts`; architecture test stays green with an empty baseline — source: skill onion-architecture; `server/.dependency-cruiser.cjs`.
- **C9** New domain error codes added to `DOMAIN_STATUS` in `platform/errors.ts` (unmapped → 400); zod validation → 422; lists are arrays or `{ items, next_cursor }` — source: server INSIGHTS 2026-11-26.
- **C10** A POST without body reaches zod as `null`: optional bodies (`POST /ci/sync`) use `.nullish().transform(b => b ?? {})` — source: server INSIGHTS 2026-11-25.
- **C11** Any promise not awaited in server code gets a `.catch` that logs — source: server INSIGHTS 2026-11-20 (JobRunner).
- **C12** Test the Octokit adapter by `vi.stubGlobal('fetch', …)` serving JSON per URL path; never hit GitHub — source: server INSIGHTS 2026-11-30.
- **C13** Migration: one pure-add generation (no column drop/rename in the same generation); `pnpm db:generate` then `pnpm db:migrate` — source: server INSIGHTS 2026-11-26 (drizzle-kit prompts).
- **C14** Server dependency added with the global `pnpm` in `server/` (not `npx pnpm@10`) — source: server INSIGHTS 2026-11-24.
- **C15** Test fixtures never contain literal secret-shaped strings; build fake keys at runtime (`` `sk-or-${'a1B2'.repeat(8)}` ``) — source: root INSIGHTS 2026-11-24 (pr-self-review secret rule); server INSIGHTS 2026-12-06.
- **C16** Integration tests (`*.it.test.ts`) build the app with `MockGitHubClient`/mock overrides; a "no token" case uses a secrets mock with no `GITHUB_TOKEN`, not the developer's `~/.devdigest/secrets.json` — source: server INSIGHTS 2026-12-05; server CLAUDE.md (hermetic tests).
- **C17** No hardcoded UI text; every key in `client/messages/en/*.json`; shared components take translated strings as props — source: client CLAUDE.md; client INSIGHTS 2026-11-20.
- **C18** Data only through `lib/hooks/ci.ts` (`queryOptions` factories, keys general → specific); no fetch in components; no query data copied into state — source: skill frontend-ui-architecture.
- **C19** `src/vendor/**` in the client changes only as a contract sync (S1) or the noted NAV change (S11) — source: client CLAUDE.md; client INSIGHTS 2026-11-26.
- **C20** Keyboard-only behaviour (NFR7) cannot rely on `@testing-library/user-event`; test focus logic with `fireEvent.keyDown` + `document.activeElement`, and verify Tab order in the browser at the join point — source: client INSIGHTS 2026-12-04.
- **C21** `beforeEach` with a block body; fake timers with TanStack need `notifyManager.setScheduler` — source: client INSIGHTS 2026-11-26, 2026-11-25.
- **C22** Do not touch: the multi-run (Multi-Agent Review) service, the PR feed / Pull Requests list, `platform/local-only.ts`, 127.0.0.1 binding, helmet / rate-limit, `platform/grounding.ts`, `platform/prompt.ts` — source: user scope note; server CLAUDE.md.
- **C23** The generated workflow text and the PR body are GitHub content (English, server-side), not UI strings; everything the studio shows is i18n — source: spec NFR9.
- **C24** Every accepted string from GitHub or the result file (repo, agent name, reason) is rendered as plain text in React (no `dangerouslySetInnerHTML`, no Markdown primitive) — source: spec UT3, UT5.
- **C25** ESLint runs in client and server (`npx eslint .`); no stale `eslint-disable` — source: root INSIGHTS 2026-11-24 (linting, supersedes).

## 5. Implementation plan
Each step compiles and is testable on its own; order matters only where "depends on" says so.

### S1. Shared contracts: manifest version, result file v1, CI API DTOs, GitHubClient port — package: server (+ client copy) · depends on: — · stream: W1
- **Covers:** AC6, AC29, AC30, NFR11 (+ enables AC4, AC13–AC17, AC28, AC31, AC33, AC34, AC38, AC39, AC42, AC44, AC48)
- **Files:** `server/src/vendor/shared/contracts/eval-ci.ts` (changed), `server/src/vendor/shared/contracts/ci-export.ts` (new), `server/src/vendor/shared/adapters.ts` (changed), `server/src/vendor/shared/index.ts` (changed), `client/src/vendor/shared/**` (copy), `server/package.json`, `server/pnpm-lock.yaml` (changed: `yaml` dependency), `server/test/ci-contracts.test.ts` (new)
- **Change:**
  - `AgentManifest`: add `version: z.number().int().positive()` (required; the runner is shipped in the same export). Keep the other fields and defaults.
  - `CiResultArtifact` → v1 per §3 ("Result-file format"), `.strict()`; export `CI_RESULT_MAX_BYTES = 1_048_576`.
  - Remove the unused legacy DTOs `CiExportInput`, `CiInstallation`, `CiExport`, `CiRunStatus`, `CiRun`, `CiFile` (and their input types); keep `CiTarget`.
  - New `contracts/ci-export.ts` (imports only `zod`): `CiTrigger`, `CiPostAs`, `CiInstallMethod`, `CiInstallationState`, `CiInstallationView`, `AgentCiView`, `CiTargetCheck`, `CiSecretStatus`, `CiPreviewRequest`, `CiPreviewFile`, `CiPreview`, `CiWorkflowCheckRequest`, `CiWorkflowCheck`, `CiWorkflowRule`, `CiInstallRequest`, `CiInstallResult`, `CiInstallFailureReason`, `CiRejectionReason`, `CiSyncRequest`, `CiSyncResult`, `CiRunView`, `CiRunsPage` — shapes as in §4 "API and contracts". Export from the barrel.
  - `adapters.ts` `GitHubClient`: the additions listed in §4 (methods + payload fields + `WorkflowRunMeta { id, attempt, status, conclusion, headSha, repoFullName, prNumbers, htmlUrl, createdAt, runStartedAt, updatedAt }`, `RepoInfo`, `PullState`, `RunArtifactRead`). `findOpenPr` / `openPullRequest` return `{ url, number }`.
  - Copy the folder to the client.
  - `cd server && pnpm add yaml@^2.6.1` (global pnpm, C14) here, so W3 (adapter) and W4 (domain tests) both find it when they start in parallel.
- **Skills to apply:** zod, typescript-expert
- **Rules that must hold:** C1, C2, C15
- **Tests:** `server/test/ci-contracts.test.ts` — AC6: a manifest without `version` fails, a full one passes; AC29: v1 artifact with an extra key fails (`.strict()`), a non-40-hex `commit_sha` fails, a valid one passes; NFR11: `AgentManifest` is the same object the barrel exports to agent-runner (import identity).
- **Done when:** `pnpm exec vitest run test/ci-contracts.test.ts` passes (from `server/`) · `diff -r server/src/vendor/shared client/src/vendor/shared` prints nothing

### S2. Runner: result file v1, base-branch-only inputs, post_as, key check, redaction — package: agent-runner · depends on: S1 · stream: W2
- **Covers:** AC8, AC24, AC25, AC26, AC27, AC30, NFR1, NFR11 (+ E9, E15, UT1, UT2)
- **Files:** `agent-runner/src/version.ts` (new), `agent-runner/src/artifact.ts`, `agent-runner/src/context.ts`, `agent-runner/src/run.ts`, `agent-runner/src/index.ts`, `agent-runner/package.json` (version `1.0.0`), `agent-runner/src/run.test.ts`, `agent-runner/src/manifest.test.ts`, `agent-runner/src/artifact.test.ts` (new) (all changed unless marked)
- **Change:**
  - `version.ts`: `export const RUNNER_VERSION = pkg.version` (JSON import); `artifact.ts` uses it and builds v1 fields: `repository` (`owner/repo` from context), `commit_sha` (new `PrContext.headSha` from `pull_request.head.sha` in the event payload; missing → `RunnerError`), `agent_version` (manifest `version`), `model` (manifest model), `verdict` (= `payload.event` from `toReviewPayload`, never `review.verdict`), `blockers`.
  - `run.ts`: before any LLM call, `if (!env.OPENROUTER_API_KEY) throw new RunnerError('OPENROUTER_API_KEY is not set — add it to the repository Actions secrets')` (AC27, E9). `RunCiDeps` gets `openrouterKey` presence via env (the provider is still injected). Hard-fail path unchanged (nothing posted, no artifact).
  - `index.ts`: `resolvePostAs` → unknown non-empty value is a hard fail (exit 1, log "DEVDIGEST_POST_AS must be github_review, pr_comment or none"); unset → `github_review`. Every logged error passes `redact(message, [OPENROUTER_API_KEY, GITHUB_TOKEN])` (replaces exact values with `***`).
- **Skills to apply:** typescript-expert, zod
- **Rules that must hold:** C3, C4, C5, C6, C7, C15
- **Tests:** `run.test.ts` — AC30: artifact carries repository, commit_sha, agent_version, model, runner_version, verdict; AC26: a CRITICAL finding with `ci_fail_on: critical` → exit 1 + verdict `REQUEST_CHANGES`, model verdict `APPROVE` ignored; E15: all findings dropped → exit 0, 0 findings, artifact written; AC27/E9: no key → exit 1, `postGithubReview` never called, no artifact written, log line names the variable; AC8: `postAs: 'pr_comment'` posts a comment, `none` posts nothing; AC24/NFR1: serialized artifact and captured logs contain neither the fake key nor the fake token (built at runtime, C15). `index.ts` test (in `run.test.ts` or new `index.test.ts`): invalid `DEVDIGEST_POST_AS` → exit 1. `manifest.test.ts` — NFR11/AC6: manifest with `version` loads; without → validation error. `artifact.test.ts` — v1 artifact parses with `CiResultArtifact`.
- **Done when:** `pnpm typecheck` · `pnpm test` · `pnpm build` pass in `agent-runner/` · `grep -c "^import\|require(" agent-runner/dist/index.js` prints 0

### S3. DB: extend `ci_installations` and `ci_runs` — package: server · depends on: — · stream: W3
- **Covers:** AC17, AC30, AC34, AC36, AC37, AC39, AC42, NFR6 (+ E14)
- **Files:** `server/src/db/schema/ci.ts` (changed), `server/src/db/migrations/0022_<generated>.sql` + `meta/` (new, generated)
- **Change:** `ci_installations` add: `workspace_id uuid not null → workspaces (cascade)`, `repo_id uuid → repos (set null)`, `state text enum(pr_open, pr_closed, manual, active, replaced) not null default 'pr_open'`, `exported_version int not null`, `exported_fail_on text not null`, `exported_agent_name text not null`, `choices jsonb not null`, `pr_number int`, `pr_url text`, `exported_at timestamptz not null default now()`, `activated_at timestamptz`, `replaced_by_agent_id uuid → agents (set null)`, `ingest_after timestamptz`, `last_synced_at timestamptz`, `last_sync_error text`, `last_rejection_reason text`, `last_rejection_at timestamptz`; unique `(agent_id, repo)`; index `(workspace_id, repo)`. `ci_runs` add: `workspace_id uuid not null → workspaces (cascade)`, `agent_run_id uuid not null unique → agent_runs (cascade)`, `repo text not null`, `workflow_run_id bigint not null`, `run_attempt int not null default 1`, `commit_sha text`, `verdict text`, `critical int`, `warning int`, `suggestion int`, `agent_version int`, `runner_version text`; unique `(repo, workflow_run_id, run_attempt)`; index `(workspace_id, ran_at desc, id desc)`; index `(ci_installation_id, ran_at desc)`. Pure add (C13); the tables have no writer today, so NOT NULL adds are safe (R4).
- **Skills to apply:** drizzle-orm-patterns, postgresql-table-design, onion-architecture
- **Rules that must hold:** C8, C13, C22
- **Tests:** covered by S7 `server/test/ci-repositories.it.test.ts` (migrations applied by the test harness); here only generation.
- **Done when:** `pnpm db:generate` produces one new migration with only `ALTER TABLE … ADD` / `CREATE INDEX` / `CREATE UNIQUE INDEX` statements · `npx eslint src/db/schema/ci.ts` passes

### S4. Adapters: GitHub CI methods, YAML codec, runner bundle, zip, config — package: server · depends on: S1 · stream: W3
- **Covers:** AC4, AC7, AC13, AC14, AC15, AC16, AC28, AC34, AC39, AC42, AC44, AC45, AC48 (+ E3, E4, E21, E22, NFR1)
- **Files:** `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts`, `server/src/adapters/archive/index.ts` (changed), `server/src/adapters/yaml/index.ts` (new), `server/src/adapters/runner-bundle/index.ts` (new), `server/src/platform/config.ts` (changed), `server/test/github-octokit-ci.test.ts`, `server/test/ci-adapters-io.test.ts` (new)
- **Change:**
  - (`yaml` dependency already added in S1.)
  - `octokit.ts`: implement the §4 `GitHubClient` additions (`withRetry`/`withTimeout` like the others; SDK errors leave as `ExternalServiceError` with `details: { status, githubMessage, rateLimited }` — `rateLimited` from `x-ratelimit-remaining: 0` or 429). `commitFiles`: `resetToBase` → parent = base head and `updateRef(force: true)`; `deletePaths` → tree entries `{ path, mode: '100644', type: 'blob', sha: null }`. `listActionsSecretNames` → `null` on 403/404. `readRunArtifactFile`: list artifacts by name, `size_in_bytes > maxBytes` → `too_large`; download zip, `unzipSync` (fflate), entry size > maxBytes → `too_large`; missing → `missing`. `listWorkflowRuns(repo, file, { createdAfter, limit })` filters `event=pull_request`, `status=completed`.
  - `mocks.ts` `MockGitHubClient`: in-memory implementations with seedable runs/artifacts/secrets/visibility and recorded commits (for S6–S8 tests).
  - `archive/index.ts`: add `zipFiles(files: { path, bytes }[]): Uint8Array` (fflate `zipSync`).
  - `yaml/index.ts`: `createYamlCodec(): YamlCodec` — `parseWithLines(text)` → `{ ok: false, line, message } | { ok: true, value, lineOf(path) }` (`yaml` `parseDocument` + `LineCounter`), `stringify(value)`.
  - `runner-bundle/index.ts`: `createRunnerBundle(dir): RunnerBundle` → `read(): Promise<{ bytes, version, sizeBytes } | null>` (cached).
  - `config.ts`: optional `CI_RUNNER_DIR` (default `<server>/../agent-runner`).
- **Skills to apply:** onion-architecture (references/composition-root, adapters rule), typescript-expert
- **Rules that must hold:** C8, C11, C12, C14, C15
- **Tests:** `github-octokit-ci.test.ts` (stubbed fetch, C12) — AC14: `findOpenPr` returns number; AC13/AC42: `commitFiles` with `resetToBase` + `deletePaths` sends `sha: null` entries and force-updates the ref; AC44/E21: secrets 403 → `null`, 200 → names; AC48: visibility mapped; AC34: merged/closed/open; AC28/AC39: runs list maps `pull_requests` numbers and conclusion; AC29: artifact `size_in_bytes` 2 MB → `too_large` without a download call; AC15/E4: 403 "workflow" message keeps `githubMessage` in details. `ci-adapters-io.test.ts` — AC7: YAML codec reports the line of a syntax error and `lineOf(['on','pull_request_target'])`; AC4: runner bundle returns version + size from a temp dir, `null` when `dist/index.js` is missing; AC16: `zipFiles` round-trips through `unzipSync`.
- **Done when:** `pnpm exec vitest run test/github-octokit-ci.test.ts test/ci-adapters-io.test.ts` passes · `npx eslint src/adapters src/platform/config.ts` passes

### S5. ci domain: types, ports, errors and pure policies — package: server · depends on: S1 · stream: W4
- **Covers:** AC2, AC4, AC5, AC6, AC7, AC9, AC18, AC19, AC20, AC21, AC22, AC23, AC29, AC33, AC36, AC40, AC41, AC42, AC43, AC45, AC46, NFR2 (+ E1, E2, E8, E11, E12, E18, E20, UT2, UT4, UT7)
- **Files:** `server/src/modules/ci/domain/{types,errors,ports,model-map,files,workflow,workflow-safety,result-match,states}.ts` (new), `server/test/ci-domain-workflow.test.ts`, `server/test/ci-domain-policies.test.ts` (new)
- **Change:**
  - `types.ts`: `Installation`, `StoredState`, `DisplayState`, `ExportChoices`, `CiFileSet`, `WorkflowRun`, `CiResult` (plain TS mirror of v1), `RecordedRun`, `RejectionReason`, `InstallFailureReason`.
  - `errors.ts` (`DomainError` subclasses): `ci_model_not_on_openrouter`, `ci_workflow_unsafe` (details: errors), `ci_replace_not_confirmed`, `ci_runner_bundle_missing`, `ci_install_failed` (details: reason), `ci_target_unsupported`, `ci_no_triggers`.
  - `ports.ts`: `CiInstallationsRepository`, `CiRunsRepository` (`knownRunKeys`, `recordRun` atomic, `listPage`, `listRecentForAgent`), `CiAgentSource` (`get(ws, id)` → name, version, provider, model, systemPrompt, strategy, ciFailOn, enabled skills `{ name, body }` in order), `CiRepoSource` (`get(ws, repoId)`, `list(ws)`), `CiGitHub` (narrow version of the §4 methods + `InstallFailure` result type), `YamlCodec`, `ManifestCodec` (`render(input) → text`), `ZipWriter`, `RunnerBundle`, `Clock`, `CiLog`.
  - `model-map.ts`: `toOpenRouterId(provider, model)` (P2 static table).
  - `files.ts`: `slugify`, `uniqueSlugs` (skill name collisions → `-2`, `-3`), `buildManifestInput(agent, openrouterId)` (AC6 field set), `buildFileSet({ agentSlug, manifestText, skills, runner, workflowText })` → exactly the AC4 paths in order: manifest, skills, `.devdigest/memory.jsonl` (empty), `.devdigest/runner/index.js`, workflow; only the workflow `editable` (AC5). `replacedPaths(defaultBranchPaths, fileSet)` → `.devdigest/agents/*`, `.devdigest/skills/*` not written (AC42).
  - `workflow.ts`: `CI_CHECK_NAME = 'devdigest-review'`, `WORKFLOW_PATH`, `PINNED_ACTIONS`, `SKIP_FORK_LINE`, `SKIP_NOT_INSTALLED_LINE`, `renderWorkflow({ triggers, postAs })` per §3 (triggers only the chosen `pull_request` types, AC18; permissions AC19; key only in the review step env, AC20; fork skip AC21; pinned SHAs AC22; base checkout AC23; not-installed skip AC43; upload step).
  - `workflow-safety.ts`: `checkWorkflow(doc)` per §3 (AC7 errors, AC45 warnings); a `uses:` value is pinned iff it matches `@[0-9a-f]{40}$` or starts with `./`.
  - `result-match.ts`: `matchResult(result, run, installation) → { ok: true } | { ok: false, reason }` (AC29).
  - `states.ts`: `displayState(inst, agent)` (AC36), `activeCount(list)` (AC33), `onPrState(inst, prState)` (AC34), `replacedBy(installs, activated)` (AC42), `otherAgent(installs, agentId)` (AC42), `classifyRun(run, artifact)` → `record | fail | cancel | skip`.
- **Skills to apply:** onion-architecture (domain ring), typescript-expert
- **Rules that must hold:** C8 (no npm imports, `import type` from shared), C23
- **Tests:** `ci-domain-workflow.test.ts` (parse the rendered text with the real `yaml` package in the test only) — AC18: `on` has only `pull_request` with the chosen types; AC19: permissions exactly `contents: read` + `pull-requests: write`, `read` with `none`; AC20: `secrets.OPENROUTER_API_KEY` appears once, in the review step env; AC21/E8: fork step line + `if:` guards; AC22: every `uses:` matches a 40-hex SHA; AC23/E18: checkout `ref` is the base SHA; AC43/E11: skip line present; AC8: `DEVDIGEST_POST_AS` equals the choice; NFR2/UT2: no `${{` inside any `run:` value; AC46: job name equals `CI_CHECK_NAME`; AC7: `checkWorkflow(renderWorkflow(...))` returns no errors. `ci-domain-policies.test.ts` — AC7: `pull_request_target`, `issue_comment`, `workflow_run`, `contents: write`, `write-all`, missing `permissions` each produce an error with its line; AC45/E20: `actions/checkout@v4` → warning only; AC4/E1: file set paths for 2 skills and for 0 skills; AC5: only the workflow editable; AC6: manifest input fields; AC40/E2: `openai`/`gpt-4.1` → `openai/gpt-4.1`; AC41: unknown model → `null`; AC29/E12: each mismatch reason; AC36: version or fail-on diff → `outdated`; AC33: active+outdated counted; AC34: merged → active, closed → pr_closed; AC42: replaced paths and `replacedBy`.
- **Done when:** `pnpm exec vitest run test/ci-domain-workflow.test.ts test/ci-domain-policies.test.ts` passes · `npx eslint src/modules/ci/domain` passes

### S6. ci application: export, sync/ingest, queries — package: server · depends on: S5 · stream: W4
- **Covers:** AC3, AC4, AC13, AC14, AC15, AC16, AC17, AC28, AC29, AC30, AC34, AC37, AC39, AC41, AC42, AC44, AC47, AC48, NFR1, NFR3, NFR4, NFR10, NFR12 (+ E3–E7, E10, E12–E16, E19, E21, E22, UT3, UT6)
- **Files:** `server/src/modules/ci/application/ci-export.service.ts`, `ci-sync.service.ts`, `ci-query.service.ts` (new), `server/test/ci-export-service.test.ts`, `server/test/ci-sync-service.test.ts` (new)
- **Change:**
  - `CiExportService({ installs, agents, repos, github, yaml, manifest, zip, runner, clock })`: `target(ws, agentId, repoId)` (repo must be imported → else `repo_not_found`, UT6; visibility, default branch, secret status, other agent, model id; GitHub errors degrade to `unknown`/installation-only); `preview(ws, agentId, req)` (no GitHub call — NFR3; `ci_model_not_on_openrouter`, `ci_runner_bundle_missing`); `checkWorkflow(text)`; `install(ws, agentId, req)` (re-check workflow → 422; other agent without confirm → 409; commit with `resetToBase` + `deletePaths`; reuse open PR else open one; upsert installation `pr_open`, choices, exported version/fail-on/name, `pr_number/url`, `ingest_after` = now when new; `InstallFailure` → `ci_install_failed { reason }`); `zip(ws, agentId, req)` (same file set; upsert `manual`).
  - `CiSyncService({ installs, runs, github, clock, log })`: `sync(ws, { agentId? })` per §3 "How the studio fetches runs" / "Run classification" / "Matching" / "Export PR merged/closed"; repos in parallel (≤ 10), per-installation failure sets `last_sync_error` and keeps going; never throws for GitHub failures; returns `CiSyncResult`. Rejection logs exactly `{ event: 'ci.result.rejected', repo, workflowRunId, reason }` (NFR10). CI runs are stored with no PR id (AC47).
  - `CiQueryService({ installs, runs, agents })`: `agentView(ws, agentId)` (display states, `active_count`, 20 recent runs, AC38), `runsPage(ws, cursor, limit=50)` + sync notice (NFR12 first-run rule in §3).
- **Skills to apply:** onion-architecture (application ring, references/composition-root), typescript-expert
- **Rules that must hold:** C8, C11, C22
- **Tests:** `ci-export-service.test.ts` (in-memory fakes) — AC3/UT6: unknown repo id → `repo_not_found`, no GitHub call; AC4/NFR3: preview with 20 skills makes 0 GitHub calls and returns 24 files; AC41: unmapped model → error; AC13/E6: PR targets the GitHub default branch (`develop`), title "Add DevDigest CI review"; AC14/E5: open PR present → no `openPullRequest`, `updated_existing_pr: true`; AC15/E3/E4: each failure → `ci_install_failed` with its reason, installation not written; AC16: zip entries equal the PR's file set byte for byte; AC17: state `pr_open` / `manual` with exported version; AC37: choices stored and returned; AC42/E7: other agent without confirm → 409, with confirm → `deletePaths` contains its manifest + skills; UT4: unsafe edited workflow → 422; AC44/E21: `null` secret names → `unknown`; AC48/E19: public → `visibility: 'public'`; NFR1: no request to GitHub reads a secret value (fake records method names; only names listed). `ci-sync-service.test.ts` — AC28/E13: runs of a repo without installation are never fetched; AC29/E12: SHA mismatch → no record, `last_rejection_reason = commit_mismatch`, one log line without result content (NFR10); AC29: `too_large` and `format`; AC30/E14: same run synced twice → one record; E15: 0-finding result recorded; AC39/E16: failure without artifact → `failed`, cancelled → `cancelled`; skipped success without artifact → not recorded; AC34/E10: merged → `active`, closed → `pr_closed`, manual + first result → `active`; AC42: activation marks the other agent's installation `replaced`; NFR12/E22: GitHub throws → result `unreachable: true`, stored runs untouched; NFR4: 10 repos run concurrently (fake with a gate: all 10 started before any resolves).
- **Done when:** `pnpm exec vitest run test/ci-export-service.test.ts test/ci-sync-service.test.ts` passes · `npx eslint src/modules/ci/application` passes

### S7. ci infrastructure and platform adapters — package: server · depends on: S3, S4, S6 · stream: W5
- **Covers:** AC6, AC15, AC28, AC30, AC31, AC38, AC47, NFR6, NFR11 (+ E14)
- **Files:** `server/src/modules/ci/infrastructure/ci-installations.repository.ts`, `ci-runs.repository.ts`, `ci-repos.reader.ts`, `manifest-codec.ts`, `mappers.ts` (new), `server/src/platform/ci-adapters.ts` (new), `server/test/ci-manifest-codec.test.ts`, `server/test/ci-adapters.test.ts`, `server/test/ci-repositories.it.test.ts` (new)
- **Change:**
  - Drizzle repositories implementing the S5 ports; mappers row ⇄ domain (parse `choices` jsonb with a zod schema in the mapper). `CiRunsRepository.recordRun` = one `db.transaction`: insert `agent_runs` (`source: 'ci'`, `prId: null`) then `ci_runs` with `onConflictDoNothing` on `(repo, workflow_run_id, run_attempt)`; on conflict roll back (no orphan `agent_runs`). `listPage` keyset on `(ran_at desc, id desc)` joined with `agent_runs` + `agents`; cursor = base64 of `ranAt|id`.
  - `manifest-codec.ts`: `render(input)` = `AgentManifest.parse(input)` then `yaml.stringify` (NFR11: the studio writes only what the runner's schema accepts).
  - `ci-repos.reader.ts`: read-only `repos` by id / workspace.
  - `platform/ci-adapters.ts`: `makeCiAgentSource(agentsRepo, skillsRepo)`, `makeCiGitHub(() => container.github())` with the §3 failure mapping (AC15) and `ConfigError` → `no_token`.
- **Skills to apply:** onion-architecture (references/drizzle), drizzle-orm-patterns, zod, typescript-expert
- **Rules that must hold:** C8, C13, C15, C16
- **Tests:** `ci-manifest-codec.test.ts` — AC6/NFR11: rendered YAML parsed with `yaml` + `AgentManifest.safeParse` succeeds and keeps name, OpenRouter model, prompt, skills, strategy, `ci_fail_on`, `version`; E1: empty skills list. `ci-adapters.test.ts` — AC15: 403 with "workflow" message → `workflow_permission`; 403 → `contents_permission`; rate-limited → `rate_limited`; `ConfigError` → `no_token`. `ci-repositories.it.test.ts` — AC30/E14: `recordRun` twice → 1 `agent_runs` + 1 `ci_runs` row, `source = 'ci'`; AC47: an `agent_runs` CI row for a repo whose PR is imported is absent from the PR run-history query of the reviews repository (call the route in S8 test instead if the repository is not reachable — keep one of the two); NFR6: 10,000 seeded rows → first page of 50 returned in < 2 s, `next_cursor` yields the next 50 with no overlap; AC38: `listRecentForAgent` returns 20 newest.
- **Done when:** `pnpm exec vitest run test/ci-manifest-codec.test.ts test/ci-adapters.test.ts` passes · `pnpm exec vitest run test/ci-repositories.it.test.ts` passes with Docker · `npx eslint src/modules/ci/infrastructure src/platform/ci-adapters.ts` passes

### S8. ci http, module wiring, error codes (+ P1) — package: server · depends on: S7 · stream: W5
- **Covers:** AC1, AC3, AC4, AC7, AC13, AC14, AC15, AC16, AC17, AC28, AC29, AC30, AC31, AC33, AC37, AC38, AC39, AC44, AC45, AC47, NFR4, NFR6, NFR12 (+ AC30 via P1)
- **Files:** `server/src/modules/ci/http/routes.ts`, `schemas.ts`, `presenter.ts`, `server/src/modules/ci/index.ts` (new), `server/src/modules/index.ts`, `server/src/platform/errors.ts`, `server/src/platform/container.ts` (changed), `server/src/modules/skills/infrastructure/skills-stats.reader.ts` (changed, P1), `server/test/ci-routes.it.test.ts` (new)
- **Change:** Routes of §4 (each: zod-parsed input → `getContext` → one service call → presenter). `POST /agents/:id/ci/zip` sets `content-type: application/zip` and `content-disposition`. `POST /ci/sync` optional body per C10. `index.ts` factory builds repositories, `CiExportService`, `CiSyncService`, `CiQueryService` from `app.container` (container gains getters only for what it already owns: `github`, `agentsRepo`, `skillsRepo`, logger; the yaml/zip/runner adapters are constructed in `container.ts` getters `ciYaml`, `ciZip`, `ciRunnerBundle`). Add the S5 error codes to `DOMAIN_STATUS` (`ci_model_not_on_openrouter` 409, `ci_workflow_unsafe` 422, `ci_replace_not_confirmed` 409, `ci_runner_bundle_missing` 409, `ci_install_failed` 502, `ci_target_unsupported` 400, `ci_no_triggers` 422). Register `ci` in `modules/index.ts`. P1: add `eq(t.agentRuns.source, 'local')` to the pull-frequency join.
- **Skills to apply:** onion-architecture (references/fastify), fastify-best-practices, zod, typescript-expert, drizzle-orm-patterns (P1 change)
- **Rules that must hold:** C8, C9, C10, C16, C22
- **Tests:** `ci-routes.it.test.ts` (app with `MockGitHubClient`, mock runner bundle dir) — AC4: preview lists the 5 kinds, runner `contents: null`; AC7: check returns `forbidden_trigger` with its line; AC13: install answers `pr_url`; AC14: second install → same PR; AC15/E3: no token (secrets mock without `GITHUB_TOKEN`, C16) → 502 `ci_install_failed` reason `no_token`; AC16: zip route returns a zip whose entries equal preview paths; AC17/AC33/AC37: `GET /agents/:id/ci` shows the installation `pr_open` with choices; AC28–AC30/AC39: seeded mock runs → `POST /ci/sync` → `GET /ci/runs` lists accepted + failed rows newest first with job URL; AC47: `GET` of the imported PR's run history does not contain the CI run; AC31/NFR6: `limit=50` + `cursor`; NFR12: mock throws → `sync.unreachable: true` on `GET /ci/runs`; P1: a CI run does not change the skill's pull total.
- **Done when:** `pnpm exec vitest run test/ci-routes.it.test.ts` passes with Docker · `pnpm exec vitest run test/architecture.test.ts` passes · `npx eslint src/modules/ci src/modules/index.ts src/platform` passes

### S9. Client data layer: API blob helper and CI hooks — package: client · depends on: S1 · stream: W6
- **Covers:** AC13, AC16, AC28, AC31, AC38, NFR4, NFR6 (+ enables every client AC)
- **Files:** `client/src/lib/api.ts` (changed), `client/src/lib/hooks/ci.ts` (new), `client/src/lib/hooks/ci.test.tsx` (new), `client/src/lib/hooks/index.ts` (changed, named re-export line in the existing style)
- **Change:** `api.ts`: `apiFetchBlob(path, init): Promise<{ blob, filename }>` (same error normalization as `apiFetch`). `ci.ts`: `ciQueries` factory — `agent(agentId)` `["ci","agent",id]`, `runs()` infinite `["ci","runs"]` (`getNextPageParam: p => p.next_cursor`), `target(agentId, repoId)` `["ci","target",agentId,repoId]` (enabled when repoId), `preview(agentId, req)` `["ci","preview",agentId,req]`, `workflowCheck(text)` `["ci","workflow-check",text]` (caller debounces); mutations `useCiInstall`, `useCiZip` (returns blob + filename), `useCiSync` (invalidates `["ci"]` on settle). All types `import type` from `@devdigest/shared` (C2).
- **Skills to apply:** frontend-ui-architecture (references/data-and-logic), react-best-practices, typescript-expert, react-testing-library
- **Rules that must hold:** C2, C18, C21
- **Tests:** `ci.test.tsx` (fetch mocked) — NFR6: runs infinite query fetches page 2 with `cursor`; AC16: `useCiZip` resolves a blob + filename from `content-disposition`; NFR4: `useCiSync` success invalidates `["ci","runs"]`; AC13: `useCiInstall` surfaces `ci_install_failed` details.reason in the error.
- **Done when:** `npx -y pnpm@10 vitest run src/lib/hooks/ci.test.tsx` passes · `npx eslint src/lib` passes

### S10. Client i18n for CI Runs, CI tab and wizard — package: client · depends on: — · stream: W6
- **Covers:** NFR9, AC1, AC2, AC10, AC11, AC13, AC15, AC21–AC48 texts (every string named in the spec)
- **Files:** `client/messages/en/ci.json`, `client/messages/en/agents.json` (changed)
- **Change:** Add keys (keep existing ones that are reused): `runs.table.{repository,agent,verdict,duration,status}`, `runs.viewJob` ("View job"), `runs.runStatus.{completed,failed,cancelled}`, `runs.verdict.{approve,requestChanges,comment}`, `runs.unreachable` ("Could not reach GitHub — showing runs up to {time}"), `runs.loadMore`; `ciTab.{heading:"CI deployment", activeIn:"Active in {count} repos", updateConfig:"Update CI config", addToCi:"Add to CI", addRepository:"Add repository", failOnLabel, recentRuns, target:"GitHub Actions", state.{prOpen:"PR open", prClosed:"PR closed", manual:"Manual — awaiting first run", active:"Active", outdated:"Outdated — exported v{exported}, current v{current}", replaced:"Replaced by {agent}"}, lastRejected:"Last result rejected: {reason}", rejection.{format,tooLarge,repositoryMismatch,prMismatch,commitMismatch,agentMismatch}, noRuns}`; `exportWizard.{subtitle:"Run {agentName} automatically on pull requests", stepAnnouncement:"Step {current} of {total}, {name}", repoLabel, modelUnavailable:"{model} is not available on OpenRouter. Pick an OpenRouter model in the agent's Config tab to export it to CI.", replaceConfirm:"{repo} already runs {agent}; replace it?", runnerMeta:"version {version} · {size}", workflowRule.{invalidYaml,forbiddenTrigger,permissionTooBroad,permissionsMissing,unpinnedAction}, lineRule:"Line {line}: {rule}", triggers.{opened,synchronize,reopened}, secretsLabel, secretAutoProvided:"Auto-provided by Actions", secretStatus.{set:"set",notSet:"not set",unknown:"unknown"}, blockMergeHint (AC10 text), checkNameLabel, copy:"Copy", copied, replaceEditsConfirm:"Replace your manual edits to devdigest-review.yml?", replaceEditsYes, replaceEditsNo, installZipTitle:"Copy files as a zip", installReason.{noToken,workflowPermission,contentsPermission,repoUnreachable,rateLimited}, viewPr:"View pull request", publicWarning:"{repo} is public: the agent's system prompt and skills will be readable by anyone.", prTitle:"Add DevDigest CI review"}`; `agents.json` `editor.tabs.ci` ("CI"). Replace `exportWizard.blockMergeDesc` text so it matches design/9.png (R8).
- **Skills to apply:** frontend-ui-architecture (references/conventions — i18n)
- **Rules that must hold:** C17
- **Tests:** none of its own; consumed by S11–S14 tests (they render with these message files).
- **Done when:** `jq . client/messages/en/ci.json` and `jq . client/messages/en/agents.json` parse

### S11. CI Runs page (+ P3 sidebar item) — package: client · depends on: S9, S10 · stream: W6
- **Covers:** AC31, AC32, AC39, NFR4, NFR5, NFR6, NFR8, NFR12 (+ E16, E17, E22, UT3, UT5)
- **Files:** `client/src/app/ci-runs/page.tsx` (new), `client/src/app/ci-runs/_components/CiRunsView/{CiRunsView.tsx,index.ts,helpers.ts,helpers.test.ts,styles.ts,CiRunsView.test.tsx}` (new), `client/src/app/ci-runs/_components/CiRunsView/hooks/useAutoSync.ts` (new), `client/src/vendor/ui/nav.ts` (changed, vendored, P3)
- **Design:** none for this page in the spec (design/7.png only shows the "CI Runs" sidebar entry) — follow the existing table pages' look.
- **Change:** Page composes `CiRunsView`. View: header (`runs.title`, `runs.subtitle`, "Refresh" button → `useCiSync`, "auto-refresh on" label), notice when `sync.unreachable` with formatted `up_to`, empty state (AC32) when no items and not loading, table with the §3 columns, status/verdict as text badges (NFR8), cost via `formatCost` with "—" for null (NFR5), duration formatted, "View job" `<a target="_blank" rel="noopener noreferrer">`, "Load more" while `hasNextPage`. `helpers.ts`: `rowCells(run)` (— for failed/cancelled), `verdictKey`, `statusKey`, `formatDuration`. `useAutoSync`: sync on mount and every 120 s. NAV: add `{ key: "ci-runs", label: "CI Runs", icon: <existing IconName>, href: "/ci-runs" }` in a new "GLOBAL" group or the existing group the design shows — vendored change, note in the commit.
- **Skills to apply:** frontend-ui-architecture, next-best-practices, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C2, C17, C18, C19, C21, C24
- **Tests:** `helpers.test.ts` — AC39: failed row → verdict/findings/cost "—"; NFR5/E17: `cost_usd: null` → "—", `0.0123` → "$0.0123"-style. `CiRunsView.test.tsx` — AC31: columns and "View job" href; AC32: empty texts; AC39/E16: "Failed" and "Cancelled" text; NFR6: "Load more" fetches the next page; NFR12/E22: notice text with time; NFR4: Refresh calls `POST /ci/sync`; UT3/UT5: an agent name `<img onerror>` renders as text.
- **Done when:** `npx -y pnpm@10 vitest run src/app/ci-runs` passes · `npx eslint src/app/ci-runs src/vendor/ui/nav.ts` passes

### S12. Agent CI tab — package: client · depends on: S9, S10 · stream: W7
- **Covers:** AC1, AC17, AC29, AC33, AC34, AC35, AC36, AC37, AC38, AC42, NFR8 (+ E10, UT3, UT5)
- **Files:** `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts}` (changed), `AgentEditor/_components/ConfigTab/{ConfigTab.tsx,constants.ts}` (changed: `CI_FAIL_ON_VALUES` promoted to `AgentEditor/constants.ts`), `AgentEditor/_components/CiTab/{CiTab.tsx,index.ts,helpers.ts,helpers.test.ts,styles.ts,CiTab.test.tsx}` (new), `CiTab/_components/{InstallationRow,RecentCiRuns}/**` (new), `AgentEditor/AgentEditor.test.tsx` (changed)
- **Design:** `docs/features/ci-export/design/7.png`
- **Change:** Add tab `{ key: "ci", labelKey: "editor.tabs.ci", icon: <existing IconName> }` and route `tab === "ci"` to `<CiTab agentId agentName />`. CiTab: `useQuery(ciQueries.agent(id))`, sync once on mount (`useCiSync({ agent_id })`); header "CI deployment" + "Active in N repos" badge (text), "Update CI config" (opens wizard for the first `outdated`, else first installation) and "Add to CI" (opens empty wizard); rows: repo, "GitHub Actions", state text (helpers map state → key + values incl. "Outdated — exported vN, current vM" and "Replaced by <agent>"), exported version, last run status + relative time, "Last result rejected: <reason>" line, per-row "Update CI config"; dashed "Add repository" row → wizard. Fail CI on select (values never/critical/warning/any, labels `agents.config.ciFailOnOptions.*`) → `useUpdateAgent({ id, patch: { ci_fail_on } })`. Recent CI runs list (20): repo, PR, verdict, time, "View job". Wizard open state lives here; the opener element ref is passed for focus return (NFR7, S13).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C2, C17, C18, C21, C24
- **Tests:** `helpers.test.ts` — AC36: outdated label values; AC42: replaced label; AC33: active count text. `CiTab.test.tsx` — AC33: heading, badge "Active in 2 repos", both buttons, "Add repository"; AC17: `pr_open` row shows "PR open" and version; AC34/E10: `pr_closed` → "PR closed", `active` → "Active"; AC29: rejection line; AC35: changing Fail CI on calls `PUT /agents/:id` with `ci_fail_on`; AC38: 20 runs rendered with "View job"; AC1: "Add to CI" and "Add repository" open the dialog; AC37: row "Update CI config" opens the wizard with that repo preselected. `AgentEditor.test.tsx` — CI tab present.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/agents/[id]/_components/AgentEditor"` passes · `npx eslint "src/app/agents/[id]"` passes

### S13. Export wizard: shell, focus, Target and Preview steps — package: client · depends on: S12 · stream: W7
- **Covers:** AC1, AC2, AC3, AC4, AC5, AC6, AC7, AC37, AC40, AC41, AC42, AC45, NFR3, NFR7, NFR8 (+ E1, E2, E7, E20, UT4, UT6)
- **Files:** `CiTab/_components/ExportWizard/{ExportWizard.tsx,index.ts,constants.ts,helpers.ts,helpers.test.ts,styles.ts,ExportWizard.test.tsx}` (new), `ExportWizard/hooks/{useExportWizard.ts,useDialogFocus.ts,useDialogFocus.test.tsx}` (new), `ExportWizard/_components/{TargetStep,PreviewStep}/**` (new, each with a test)
- **Design:** `docs/features/ci-export/design/6.png` (Target), `docs/features/ci-export/design/8.png` (Preview — the `uses: devdigest/review-action@v1` / `OPENAI_API_KEY` lines in the mockup are superseded by AC22 and the generated text)
- **Change:** `ExportWizard({ agentId, agentName, initial?: { repoId, choices }, onClose, returnFocusTo })` renders `Modal` with title "Export to CI", subtitle from `exportWizard.subtitle`, `ExportWizardSteps` (Target, Preview, Configure, Install), an `aria-live` step announcement, Back/Continue footer. `useExportWizard` (reducer): step, repoId, triggers, postAs, installMethod, workflowText, workflowEdited, confirmReplace; prefilled from `initial` (AC37). `helpers.ts`: `canContinue(step, state, checks)` — Target: repo chosen and `openrouter_id` not null and (no other agent or confirmed) (AC3, AC41, AC42); Preview: workflow check has no errors and is not pending (AC7); Configure: ≥ 1 trigger (AC9). TargetStep: one target card "GitHub Actions" (recommended, "Runs on pull_request events", preselected; `TARGETS` constant = `['gha']`, AC2); repo `SelectInput` from `useRepos()` (AC3); model message (AC41); replace confirm checkbox/button with "<repo> already runs <agent>; replace it?" (AC42). PreviewStep: "FILES TO CREATE" list from `ciQueries.preview`; selecting a file shows contents read-only, runner shows `runnerMeta` only (AC4), workflow in an editable `Textarea` with the "editable" tag (AC5); edits debounce 400 ms into `ciQueries.workflowCheck`; errors listed as "Line N: rule" and block Continue (AC7); warnings listed without blocking (AC45). `useDialogFocus`: focus trap, Escape, initial focus, focus return (NFR7).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C2, C17, C18, C20, C21, C24
- **Tests:** `helpers.test.ts` — AC3, AC7, AC9, AC41, AC42 branches of `canContinue`. `ExportWizard.test.tsx` — AC1: title, subtitle with agent name, 4 steps in order, Target current; NFR7: announcement "Step 1 of 4, Target", then "Step 2 of 4, Preview". `TargetStep.test.tsx` — AC2: only "GitHub Actions", "recommended", selected; AC3: Continue disabled until a repo is chosen; AC41/E2: model message and disabled Continue; AC42/E7: replace question, Continue enabled only after confirm. `PreviewStep.test.tsx` — AC4/E1: listed paths, runner shows version + size, no content; AC5: only the workflow is editable; AC40: manifest content shows `openai/gpt-4.1`; AC7: a check with an error renders "Line 3: …" and disables Continue; AC45/E20: warning shown, Continue enabled. `useDialogFocus.test.tsx` — NFR7: Tab from the last focusable goes to the first, Shift+Tab reverse, close returns focus to the opener (fireEvent, C20).
- **Done when:** `npx -y pnpm@10 vitest run "src/app/agents/[id]/_components/AgentEditor/_components/CiTab/_components/ExportWizard"` passes · `npx eslint "src/app/agents/[id]/_components/AgentEditor/_components/CiTab"` passes

### S14. Export wizard: Configure and Install steps — package: client · depends on: S13 · stream: W7
- **Covers:** AC8, AC9, AC10, AC11, AC12, AC13, AC14, AC15, AC16, AC17, AC44, AC46, AC48, NFR8 (+ E3, E4, E5, E19, E21)
- **Files:** `ExportWizard/_components/{ConfigureStep,InstallStep}/**` (new, each with a test), `ExportWizard/ExportWizard.tsx`, `ExportWizard/helpers.ts`, `ExportWizard/helpers.test.ts` (changed)
- **Design:** `docs/features/ci-export/design/9.png` (Configure), `docs/features/ci-export/design/10.png` (Install)
- **Change:** ConfigureStep: trigger chips opened ✓, synchronize ✓, reopened ☐ (AC9); secrets table `OPENROUTER_API_KEY` with status text set / not set / unknown from `ciQueries.target` (AC44) and `GITHUB_TOKEN` "Auto-provided by Actions"; hint text (AC10); "Post results as" radios GitHub review (recommended, default) / PR comment / None (AC8); check name `devdigest-review` from `target.check_name` with "Copy" (`navigator.clipboard.writeText`, AC46). Any option change while `workflowEdited` → confirm "Replace your manual edits to devdigest-review.yml?" (AC11; keep edit and revert the option on "no"; `helpers.applyConfigureChange`). InstallStep: options "Open a PR with these files" (recommended, default) and "Copy files as a zip" (AC12); public warning when `visibility === 'public'` (AC48); Install → `useCiInstall` → success shows "View pull request" link (AC13/AC14) and closes into the CI tab list (AC17); failure keeps the step and choices, shows `installReason.*` text and switches the offer to zip (AC15); zip → `useCiZip` → download via object URL (`helpers.downloadBlob`) (AC16).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C2, C17, C18, C21, C24
- **Tests:** `ConfigureStep.test.tsx` — AC9: defaults and Continue disabled with none; AC8: three options, GitHub review default + "recommended"; AC10: both secrets + hint; AC44/E21: "not set" and "unknown"; AC46: copy writes `devdigest-review`; AC11: change after edit asks and keeps the edit on "no". `InstallStep.test.tsx` — AC12: two options, PR default; AC13/E5: success shows "View pull request" with the URL; AC15/E3/E4: `ci_install_failed` `workflow_permission` → reason text, zip offered, choices kept; AC16: zip click calls `/ci/zip` and creates an object URL; AC48/E19: public warning text; AC17: success invalidates `["ci","agent",id]`.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/agents/[id]/_components/AgentEditor/_components/CiTab"` passes · `npx eslint "src/app/agents/[id]/_components/AgentEditor/_components/CiTab"` passes

### Contracts & migrations
- `server/src/vendor/shared/contracts/{eval-ci,ci-export}.ts`, `server/src/vendor/shared/adapters.ts`, `index.ts` → copy to `client/src/vendor/shared/`; `scripts/check-contracts.sh` at the join point.
- `server/src/db/migrations/0022_*.sql` — pure add (expand only; no contract step needed): `cd server && pnpm db:generate` then `pnpm db:migrate`.

### Verification
Runs once at the join point (multi-agent) or after S14 (single-agent).
| Package | Commands (in this order) |
|---------|--------------------------|
| repo | `./scripts/check-contracts.sh` |
| agent-runner | `pnpm typecheck` · `pnpm test` · `pnpm build` · `grep -c "^import\|require(" dist/index.js` = 0 (needs `reviewer-core/node_modules`, C6) |
| server | `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `npx eslint .` · `pnpm exec vitest run .it.test` (DB code changed; Docker) |
| client | `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .` |
| browser (main session) | NFR7: open the wizard from "Add to CI" with the keyboard only, Tab cycles inside, Escape closes, focus returns to the button, screen-reader text "Step 2 of 4, Preview"; NFR8: state/verdict badges readable in light and dark theme; NFR3: Preview list visible < 3 s for an agent with 20 skills |

### AC coverage
| AC | Steps | Test that proves it (file › case) |
|----|-------|-----------------------------------|
| AC1 | S12, S13 | `CiTab.test.tsx › AC1 Add to CI / Add repository open the dialog`; `ExportWizard.test.tsx › AC1 title, 4 steps, Target active` |
| AC2 | S5, S13 | `TargetStep.test.tsx › AC2 only GitHub Actions, recommended, preselected` |
| AC3 | S6, S13 | `TargetStep.test.tsx › AC3 Continue disabled until repo`; `ci-export-service.test.ts › AC3 unknown repo` |
| AC4 | S4, S5, S6, S13 | `ci-domain-policies.test.ts › AC4 file set`; `PreviewStep.test.tsx › AC4 listed paths, runner meta only` |
| AC5 | S5, S13 | `PreviewStep.test.tsx › AC5 only workflow editable` |
| AC6 | S1, S5, S7 | `ci-manifest-codec.test.ts › AC6 rendered manifest passes AgentManifest` |
| AC7 | S4, S5, S6, S13 | `ci-domain-policies.test.ts › AC7 rules with line`; `PreviewStep.test.tsx › AC7 Continue disabled` |
| AC8 | S2, S5, S14 | `run.test.ts › AC8 pr_comment / none`; `ci-domain-workflow.test.ts › AC8 DEVDIGEST_POST_AS`; `ConfigureStep.test.tsx › AC8 options` |
| AC9 | S5, S13, S14 | `ConfigureStep.test.tsx › AC9 defaults, Continue disabled with none` |
| AC10 | S14 | `ConfigureStep.test.tsx › AC10 secrets + hint` |
| AC11 | S14 | `ConfigureStep.test.tsx › AC11 asks, keeps edit on no` |
| AC12 | S14 | `InstallStep.test.tsx › AC12 two options, PR default` |
| AC13 | S4, S6, S8, S14 | `ci-export-service.test.ts › AC13 default branch + title`; `InstallStep.test.tsx › AC13 View pull request` |
| AC14 | S4, S6, S8 | `ci-export-service.test.ts › AC14 reuses open PR` |
| AC15 | S6, S7, S14 | `ci-adapters.test.ts › AC15 reason mapping`; `InstallStep.test.tsx › AC15 reason + zip offered` |
| AC16 | S4, S6, S8, S14 | `ci-export-service.test.ts › AC16 zip equals PR file set`; `InstallStep.test.tsx › AC16 download` |
| AC17 | S3, S6, S12, S14 | `ci-export-service.test.ts › AC17 pr_open / manual`; `CiTab.test.tsx › AC17 row` |
| AC18 | S5 | `ci-domain-workflow.test.ts › AC18 only chosen pull_request types` |
| AC19 | S5 | `ci-domain-workflow.test.ts › AC19 permissions` |
| AC20 | S5 | `ci-domain-workflow.test.ts › AC20 key only in review step` |
| AC21 | S5 | `ci-domain-workflow.test.ts › AC21 fork skip line` |
| AC22 | S5 | `ci-domain-workflow.test.ts › AC22 SHA-pinned uses` |
| AC23 | S5 | `ci-domain-workflow.test.ts › AC23 base SHA checkout` |
| AC24 | S2 | `run.test.ts › AC24 no secret in artifact or log` |
| AC25 | S2, S5 | `run.test.ts › AC8 pr_comment / none` (same grounded pipeline, existing parity tests kept) |
| AC26 | S2 | `run.test.ts › AC26 deterministic verdict + exit 1` |
| AC27 | S2 | `run.test.ts › AC27 missing key → exit 1, nothing posted` |
| AC28 | S4, S6, S7, S8 | `ci-sync-service.test.ts › AC28 no installation → not fetched`; `ci-routes.it.test.ts › AC28–AC30 sync` |
| AC29 | S1, S5, S6, S12 | `ci-sync-service.test.ts › AC29 mismatch rejected + reason`; `CiTab.test.tsx › AC29 rejection line` |
| AC30 | S1, S2, S3, S6, S7, S8 | `ci-repositories.it.test.ts › AC30 one record, source ci`; `ci-sync-service.test.ts › AC30 synced twice` |
| AC31 | S7, S8, S11 | `CiRunsView.test.tsx › AC31 columns + View job` |
| AC32 | S11 | `CiRunsView.test.tsx › AC32 empty state` |
| AC33 | S5, S12 | `CiTab.test.tsx › AC33 heading, Active in 2 repos` |
| AC34 | S4, S6, S12 | `ci-sync-service.test.ts › AC34 merged/closed/manual`; `CiTab.test.tsx › AC34 labels` |
| AC35 | S12 | `CiTab.test.tsx › AC35 Fail CI on change` |
| AC36 | S5, S12 | `ci-domain-policies.test.ts › AC36 outdated`; `CiTab helpers.test.ts › AC36 label` |
| AC37 | S6, S12, S13 | `CiTab.test.tsx › AC37 Update CI config prefills`; `ci-export-service.test.ts › AC37 choices stored` |
| AC38 | S7, S12 | `CiTab.test.tsx › AC38 20 runs with View job` |
| AC39 | S6, S8, S11 | `ci-sync-service.test.ts › AC39 failed/cancelled`; `CiRunsView.test.tsx › AC39 Failed / Cancelled` |
| AC40 | S5, S13 | `ci-domain-policies.test.ts › AC40 openai/gpt-4.1`; `PreviewStep.test.tsx › AC40 manifest shows id` |
| AC41 | S5, S6, S13 | `TargetStep.test.tsx › AC41 message + disabled` |
| AC42 | S4, S5, S6, S12, S13 | `ci-export-service.test.ts › AC42 confirm + deletePaths`; `ci-sync-service.test.ts › AC42 replaced on activation`; `TargetStep.test.tsx › AC42 replace question` |
| AC43 | S5 | `ci-domain-workflow.test.ts › AC43 not-installed skip` |
| AC44 | S4, S6, S14 | `ConfigureStep.test.tsx › AC44 not set / unknown`; `ci-export-service.test.ts › AC44 null → unknown` |
| AC45 | S5, S13 | `ci-domain-policies.test.ts › AC45 warning only`; `PreviewStep.test.tsx › AC45 Continue enabled` |
| AC46 | S5, S14 | `ConfigureStep.test.tsx › AC46 copy check name` |
| AC47 | S6, S7, S8 | `ci-routes.it.test.ts › AC47 not in PR run history` |
| AC48 | S4, S6, S14 | `InstallStep.test.tsx › AC48 public warning` |
| NFR1 | S2, S6 | `run.test.ts › AC24 …`; `ci-export-service.test.ts › NFR1 names only` |
| NFR2 | S5 | `ci-domain-workflow.test.ts › NFR2 no expressions in run:` |
| NFR3 | S6, S13 | `ci-export-service.test.ts › AC4/NFR3 0 GitHub calls`; browser check |
| NFR4 | S6, S9, S11 | `ci-sync-service.test.ts › NFR4 concurrent`; `CiRunsView.test.tsx › NFR4 Refresh` |
| NFR5 | S11, S12 | `CiRunsView helpers.test.ts › NFR5 null cost` |
| NFR6 | S3, S7, S9, S11 | `ci-repositories.it.test.ts › NFR6 10,000 rows`; `CiRunsView.test.tsx › NFR6 Load more` |
| NFR7 | S13 | `useDialogFocus.test.tsx › NFR7 trap + return`; `ExportWizard.test.tsx › NFR7 announcement`; browser check |
| NFR8 | S11, S12, S13 | text badges asserted in `CiRunsView.test.tsx`, `CiTab.test.tsx`; browser contrast check |
| NFR9 | S10 | every component test renders with `messages/en` (no literal strings; review) |
| NFR10 | S6 | `ci-sync-service.test.ts › AC29 one log line without content` |
| NFR11 | S1, S2, S7 | `ci-manifest-codec.test.ts › AC6/NFR11`; `manifest.test.ts › NFR11` |
| NFR12 | S6, S8, S11 | `ci-sync-service.test.ts › NFR12`; `CiRunsView.test.tsx › NFR12 notice` |
| UT1 | S2 | existing `run.test.ts` injection/grounding parity cases (kept) |
| UT2 | S5 | `ci-domain-workflow.test.ts › NFR2` |
| UT3 | S6, S11 | `ci-sync-service.test.ts › AC29`; `CiRunsView.test.tsx › UT3 plain text` |
| UT4 | S5, S6 | `ci-export-service.test.ts › UT4 422` |
| UT5 | S11, S12 | `CiRunsView.test.tsx › UT3/UT5 plain text` |
| UT6 | S6, S13 | `ci-export-service.test.ts › AC3/UT6` |
| UT7 | S5 | `ci-domain-workflow.test.ts › AC23` |

## 6. Execution mode

**multi-agent** — chosen by the user on 2026-12-15 (asked by the main session; the planner's recommendation).
Size L, three packages; after the shared contract step the runner, the server and the client are independent.

| Stream | Steps | Agent | Packages / files owned | Depends on | Runs in parallel with |
|--------|-------|-------|------------------------|------------|-----------------------|
| W1 | S1 | implementer | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `server/package.json`, `server/pnpm-lock.yaml`, `server/test/ci-contracts.test.ts` | — | — (first) |
| W2 | S2 | implementer | `agent-runner/**` | W1 | W3, W4, W6 |
| W3 | S3, S4 | implementer | `server/src/db/schema/ci.ts`, `server/src/db/migrations/**`, `server/src/adapters/**`, `server/src/platform/config.ts`, `server/test/{github-octokit-ci,ci-adapters-io}.test.ts` | W1 | W2, W4, W6 |
| W4 | S5, S6 | implementer | `server/src/modules/ci/{domain,application}/**`, `server/test/ci-domain-*.test.ts`, `server/test/ci-{export,sync}-service.test.ts` | W1 | W2, W3, W6 |
| W5 | S7, S8 | implementer | `server/src/modules/ci/{infrastructure,http,index.ts}`, `server/src/platform/{ci-adapters,container,errors}.ts`, `server/src/modules/index.ts`, `server/src/modules/skills/infrastructure/skills-stats.reader.ts` (P1), `server/test/ci-{manifest-codec,adapters}.test.ts`, `server/test/ci-{repositories,routes}.it.test.ts` | W3, W4 | W2, W7 |
| W6 | S9, S10, S11 | implementer | `client/src/lib/api.ts`, `client/src/lib/hooks/{ci.ts,ci.test.tsx,index.ts}`, `client/messages/en/{ci,agents}.json`, `client/src/app/ci-runs/**`, `client/src/vendor/ui/nav.ts` | W1 | W2, W3, W4 |
| W7 | S12, S13, S14 | implementer | `client/src/app/agents/[id]/_components/AgentEditor/**` | W6 | W2, W5 |

W4 tests use in-memory fakes of its own ports (no `MockGitHubClient`, no adapters), so it does not wait for W3;
the `yaml` package its workflow test parses with is installed by W1.
W5 needs both the schema/adapters (W3) and the ports/services (W4).

Join point: after ALL streams report DONE — the full Verification table runs once, here and nowhere earlier.
Then (/run-plan): architecture-reviewer with fix rounds, then plan-verifier; test-writer gap-fill only after the join point.

Each implementer instance gets this plan's path and its stream's step list; a stream starts only after every
stream it depends on is DONE.

## 7. Risks & open points
- **Q1** Execution mode — resolved 2026-12-15: multi-agent, W1–W7 as in §6 (user).
- **Q2** P1–P3 — resolved 2026-12-15: all adopted (user); P1 in S8, P2 in S5, P3 in S11.
- **R1** Action SHAs in `PINNED_ACTIONS` cannot be verified by the planner. Mitigation: the implementer resolves each tag to its commit SHA with `gh api` and records the tag in a trailing comment; the domain test only checks the 40-hex shape.
- **R2** Required-check naming: GitHub lists the check by job name (`devdigest-review`); if the user's ruleset UI shows "DevDigest review / devdigest-review (pull_request)", the copy text still matches the selectable check name. Verify once on a real repo during the demo.
- **R3** `pull-requests: read` with "None" (§3) is an interpretation of AC19; if the reviewer reads AC19 as "contents: read only", the runner cannot fetch a private repo's diff. Flag to plan-verifier.
- **R4** S3 adds NOT NULL columns to `ci_installations` / `ci_runs` without defaults. Safe because no code ever wrote these tables (grep: only `db/schema/ci.ts`), but a hand-inserted row in a dev DB would fail the migration.
- **R5** Unused legacy columns `ci_runs.findings_count`, `cost_usd`, `source` stay (cost and findings live in `agent_runs`); a later contract migration can drop them.
- **R6** agent-runner tests and build are not part of any CI workflow (P4 rejected as out of scope); the join point runs them by hand.
- **R7** The runner bundle (`agent-runner/dist/index.js`) is git-ignored; Preview fails with `ci_runner_bundle_missing` until `pnpm build` ran. `scripts/dev.sh` is not changed (not asked); the error message says what to run.
- **R8** Text defects outside the spec: `client/messages/en/ci.json` `exportWizard.blockMergeDesc` ("Requires a GitHub App — not available with PAT in local mode") contradicts design/9.png — S10 replaces it with the AC10 hint; `client/messages/en/settings.json` mentions "owned by A4" (internal track name) — not touched by this plan.
- **R9** The comment in `agent-runner/src/manifest.ts` and `index.ts` point to `server/src/modules/ci/manifest.ts` / `workflow.ts` / `constants.ts`, which will live at `server/src/modules/ci/domain/{files,workflow}.ts`; S2 may fix those comments on lines it touches.
- **R10** Skills stats (P1) and any other reader of `agent_runs` by `agent_id` will see CI rows; the PR feed and multi-run service are untouched (C22).
- Not in this plan: requirements (spec-creator) · architecture and security review (separate agents) · README / API map / agent-runner README env table updates (doc-writer after implementation) · CircleCI/Jenkins/CLI generators · a published action · `scripts/dev.sh` runner build.

# Spec: Export a review agent to CI (GitHub Actions)

Spec ID: ci-export
Status: approved
Approved: 2026-12-15 — "Так, затвердити" (includes AC42 "Replaced by" detail and NFR3/4/6 numbers)
Supersedes: —
Date: 2026-12-15 · Packages: server, client, agent-runner (CI runner bundle), reviewer-core (unchanged, reused) · Author: spec-creator (from the user's request of 2026-12-15 and the user's answers to OQ1–OQ16 of 2026-12-15, both relayed by the main session)

## Problem and user
An **agent author** has configured and tuned a review agent in the DevDigest studio (model, system
prompt, skills, Fail CI on policy, versioned, measured with evals). Today the agent reviews only when
someone starts a run in the local studio. Nothing runs it automatically on every pull request of a
team repository, and nothing can block a merge on its findings. The bundled CI runner was added in
d502e70 (`agent-runner/README.md`). It reads a checked-in manifest and skills, runs the same grounded
review as the studio, posts to the PR and exits non-zero on the deterministic gate. But nothing in
the studio produces those files. The agent's CI tab does not exist (`AgentEditor/constants.ts` has
only Config, Skills, Context, Evals). There is no CI Runs page, although the navigation already
routes `/ci-runs` and `client/messages/en/ci.json` holds draft texts. The runner also ignores the
studio's "Post results as" choice (`agent-runner/insights/INSIGHTS.md`, Open Questions 2026-07-08).
A **repository maintainer** who receives the export PR needs a workflow they can trust:
least-privilege token, no secret exposure, no execution of untrusted PR code. A **team lead** needs
to see every CI review in the studio, with cost and a link to the GitHub job, and needs proof that
each result really came from that repository's CI.

## Goals / Non-goals
**Goals**
1. An agent author can turn a configured agent into a working GitHub Actions review in one target repository by going through 4 wizard steps and merging 1 PR. DevDigest never writes to the default branch.
2. The generated workflow passes a maintainer's security review. It uses `pull_request` only, needs only 2 token permissions, keeps the LLM key in Actions secrets, pins every external action to a commit SHA, and runs no code from the PR.
3. A CRITICAL finding (with Fail CI on = critical) makes the review check fail. Made a required status check, that blocks the merge.
4. Every completed CI review appears in the studio's CI Runs page with 8 attributes: repository, PR, agent, verdict, findings, cost, duration and job link. A result is accepted only when the studio fetched it itself from GitHub for an installed repository.
5. The agent's CI tab shows every installation, its workflow version, its state and the run history, and lets the author update an outdated installation.

**Non-goals**
- CircleCI, Jenkins and Generic CLI generators. They are hidden until a generator exists (request; user answer OQ2).
- A published marketplace action (`devdigest/review-action@v1` in the mockup is a placeholder). The workflow runs the runner bundled into the target repo (request).
- Reviewing fork PRs with secrets. There is no `pull_request_target` workaround (request). Fork PRs are skipped without failing (user answer OQ6 → AC21).
- A push endpoint that GitHub Actions calls to deliver results. The studio is local-only and fetches results from GitHub itself (user answer OQ1).
- Using workspace memory in the CI review. `.devdigest/memory.jsonl` is exported as an empty placeholder (user answer OQ15).
- More than one agent per target repository. Exporting a second agent replaces the first (user answer OQ13 → AC42).
- Listing CI runs in a PR's run history in the studio. They appear only on the CI Runs page and the agent's CI tab (user answer OQ11 → AC47).
- Reading or setting the value of any GitHub Actions secret from the studio (request, flow step 3). AC44 reads secret names only.
- Configuring the target repo's ruleset / branch protection. The studio only explains that the check must be required and names it (→ AC10, AC46).
- Changes to the Multi-Agent Review (multi-run) service and the PR feed / Pull Requests list (request).
- Protecting against a collaborator with write access who edits the workflow file itself in their own PR. That is GitHub's trust model; the maintainer's review of workflow changes covers it.
- Byte-identical results between studio and CI runs. The same manifest guarantees the same configuration, not the same model output (request).
- API routes, result-file format, storage, how the studio talks to GitHub → implementation-planner.

## User stories
- **US1** — As an agent author, I want to export a configured agent to a GitHub repository through a guided wizard, so that the agent reviews every PR there without me starting runs. → AC1–AC9, AC11–AC17, AC40–AC42, AC44, AC48
- **US2** — As a repository maintainer reviewing the export PR, I want the generated workflow to be least-privilege and safe against untrusted PR content, so that installing it cannot leak secrets or grant extra rights. → AC7, AC18–AC24, AC43, AC45
- **US3** — As a PR author in the target repository, I want the agent's result on my PR and a check that fails on blocking findings, so that I see the issues and cannot merge a blocked PR once the check is required. → AC8, AC10, AC25–AC27, AC46
- **US4** — As an agent author, I want the agent's CI tab to show where the agent is installed, the exported version, its state, its CI history and its Fail CI on setting, so that I can keep installations current. → AC33–AC38
- **US5** — As a team lead, I want a CI Runs page listing every CI review with repository, PR, agent, verdict, findings, cost, duration and a link to the job, so that I can audit CI reviews and their cost. → AC31, AC32, AC39, AC47
- **US6** — As the owner of the DevDigest workspace, I want CI results accepted only from a verified channel and linked to the right repository, PR and commit, so that nobody can forge or misattribute a CI review. → AC28–AC30

## Workflow

```mermaid
flowchart TD
  A["Author clicks 'Add to CI' on the CI tab — AC1"] --> B["Target: GitHub Actions + imported repo — AC2, AC3"]
  B --> R{"Repo already runs another agent? — AC42"}
  R -- "yes, not confirmed" --> B
  R -- "no / replace confirmed" --> M{"Model available on OpenRouter? — AC40, AC41"}
  M -- no --> X["Export blocked with message — AC41"]
  M -- yes --> C["Preview: files, workflow editable — AC4–AC6"]
  C --> D{"Edited workflow passes the safety check? — AC7, AC45"}
  D -- no --> C
  D -- yes --> E["Configure: triggers, post as, secrets, check name — AC8–AC11, AC44, AC46"]
  E --> F{"Install option — AC12, AC48"}
  F -- "Open a PR" --> G["Commit to devdigest/ci + open or update PR — AC13, AC14"]
  F -- "Copy files as a zip" --> H["Download zip — AC16"]
  G -- fails --> I["Reason shown, zip offered — AC15"]
  G -- ok --> J["Installation listed on CI tab — AC17"]
```
The author's path through the Export to CI wizard: US1, AC1–AC17, AC40–AC42, AC44–AC46, AC48, E2–E7.

```mermaid
sequenceDiagram
  actor M as Maintainer
  participant GH as GitHub (target repo)
  participant R as CI runner (in the repo's Actions)
  participant L as LLM provider (OpenRouter)
  participant DD as DevDigest studio
  M->>GH: merges the export PR, adds OPENROUTER_API_KEY secret
  M->>GH: opens a test PR (same repo, not a fork)
  GH->>R: pull_request event (opened / synchronize) — AC18
  R->>R: uses runner, manifest and skills of the base branch — AC23, AC43
  R->>L: grounded review of the PR diff — AC25
  R->>GH: posts review / comment, check passes or fails — AC8, AC26
  R->>GH: keeps the result file (no secrets) with the job — AC24
  DD->>GH: fetches workflow runs and results of installed repos with its own token — AC28
  DD->>DD: checks repo, PR, commit, agent; records the CI run — AC29, AC30, AC39
```
Who takes part in one CI review, from merge to the CI Runs page: US2, US3, US5, US6, AC18–AC30, AC39, AC43.

```mermaid
stateDiagram-v2
  [*] --> PrOpen: Install via PR (AC17)
  [*] --> Manual: Install via zip (AC17)
  PrOpen --> Active: export PR merged (AC34)
  PrOpen --> Closed: export PR closed unmerged (AC34)
  Manual --> Active: first verified result received (AC34)
  Active --> Outdated: agent version or Fail CI on changed (AC36)
  Outdated --> PrOpen: Update CI config (AC37)
  Closed --> PrOpen: Add to CI again (AC13, E10)
  Active --> Replaced: another agent's export merged (AC42)
  Outdated --> Replaced: another agent's export merged (AC42)
```
The states of one installation (one agent in one repository) as the CI tab shows them: US4, AC17, AC34, AC36, AC37, AC42.

## Acceptance criteria (EARS)
| ID | Pattern | Requirement | Story | Source |
|----|---------|-------------|-------|--------|
| AC1 | event-driven | WHEN the user clicks "Add to CI" or "Add repository" on the agent's CI tab, the studio shall open the "Export to CI" dialog titled with "Run <agent name> automatically on pull requests", showing the four steps Target, Preview, Configure, Install in this order, with Target active. | US1 | request; design/6.png, design/7.png |
| AC2 | ubiquitous | The Target step shall offer only targets whose file generator is implemented. In this release that is "GitHub Actions" alone, labelled "recommended", described "Runs on pull_request events" and preselected. | US1 | request ("only if generators are really implemented"); design/6.png; user answer OQ2 |
| AC3 | state-driven | WHILE no target repository is chosen in the Target step, the wizard shall keep "Continue" disabled. The repository is picked from the repositories imported into the current DevDigest workspace. | US1 | request (flow step 1); user answer OQ3 |
| AC4 | event-driven | WHEN the user reaches the Preview step, the wizard shall list under "FILES TO CREATE" exactly these files: `.devdigest/agents/<agent-slug>.yaml`, one `.devdigest/skills/<skill-slug>.md` per skill attached to the agent, an empty `.devdigest/memory.jsonl` placeholder, the bundled runner `.devdigest/runner/index.js` and `.github/workflows/devdigest-review.yml`. Selecting a file shows its content; the runner shows only its version and size. | US1 | request (Preview; flow step 1); design/8.png; `agent-runner/README.md`; user answer OQ15 |
| AC5 | ubiquitous | The Preview step shall mark only `.github/workflows/devdigest-review.yml` as "editable" and show every other file read-only. | US1 | request; design/8.png |
| AC6 | ubiquitous | The exported manifest shall contain the agent's name, model (as the OpenRouter id per AC40), system prompt, attached skills, review strategy, Fail CI on policy and agent version, in a form the CI runner shipped in the same export accepts without a validation error. | US1 | request ("versioned configuration … same Zod schema"); `agent-runner/src/manifest.ts`; user answer OQ12 |
| AC7 | unwanted | IF the edited workflow is not valid YAML, or contains a `pull_request_target`, `issue_comment` or `workflow_run` trigger, or grants token permissions beyond `contents: read` and `pull-requests: write`, THEN the wizard shall keep "Continue" disabled and name the offending line and rule. | US2 | request (workflow security); user answer OQ8 (proposal adopted) |
| AC8 | ubiquitous | The Configure step shall offer "Post results as" with "GitHub review" (labelled "recommended", default), "PR comment" and "None (exit code only)", and the CI runner in the target repository publishes in the chosen way. | US1, US3 | request; design/9.png; `agent-runner/insights/INSIGHTS.md` Open Questions 2026-07-08 |
| AC9 | ubiquitous | The Configure step shall offer the triggers `pull_request:opened` and `pull_request:synchronize` (both selected by default) and `pull_request:reopened` (not selected by default), with "Continue" disabled while no trigger is selected. | US1 | request ("opened, synchronize, optionally reopened"); design/9.png |
| AC10 | ubiquitous | The Configure step shall list the secrets the workflow expects, `OPENROUTER_API_KEY` and `GITHUB_TOKEN` ("Auto-provided by Actions"), followed by the hint that blocking merges requires Fail CI on plus a required status check in the repo's ruleset or branch protection, and that a REQUEST_CHANGES review alone blocks only under configured review rules. | US1, US3 | request (flow steps 3, 6); design/9.png |
| AC11 | event-driven | WHEN the user changes a Configure option after having edited the workflow in Preview, the wizard shall ask "Replace your manual edits to devdigest-review.yml?" and keep the edited file unless the user confirms. | US1 | conflict: step order Preview → Configure vs editable workflow; user answer OQ7 |
| AC12 | ubiquitous | The Install step shall offer "Open a PR with these files" (labelled "recommended", default) and "Copy files as a zip". | US1 | request; design/10.png |
| AC13 | event-driven | WHEN the user clicks "Install" with "Open a PR with these files", the studio shall commit the files to the branch `devdigest/ci` of the target repository and open a PR titled "Add DevDigest CI review" against the repository's default branch, then show a "View pull request" link. | US1 | request; design/10.png; `client/messages/en/ci.json` |
| AC14 | unwanted | IF the target repository already has an open PR from `devdigest/ci`, THEN Install shall update that branch and that PR instead of opening a second PR. | US1 | gap (repeat export); E5 |
| AC15 | unwanted | IF opening the PR fails (no GitHub token configured, token lacks permission to write workflow files or contents, repository unreachable, GitHub rate limit), THEN the wizard shall stay on Install with all choices kept, show the reason (naming the missing permission when known) and offer "Copy files as a zip". | US1 | gap (dependency fails); E3, E4 |
| AC16 | event-driven | WHEN the user clicks "Install" with "Copy files as a zip", the studio shall download one zip containing the same files, paths and contents that the PR would contain. | US1 | request; design/10.png |
| AC17 | event-driven | WHEN Install succeeds, the agent's CI tab shall list the installation for that repository with target "GitHub Actions", the exported agent version and state "PR open" (PR option) or "Manual — awaiting first run" (zip option). | US1, US4 | request (CI tab shows installations); design/7.png |
| AC18 | ubiquitous | The generated workflow shall start only on the `pull_request` event types chosen in Configure and on no other event. | US2 | request (workflow security: "use pull_request") |
| AC19 | ubiquitous | The generated workflow shall grant the job token no permission beyond `contents: read` and `pull-requests: write`, leaving out `pull-requests: write` when "None (exit code only)" is chosen. | US2 | request (least privilege) |
| AC20 | ubiquitous | The generated workflow shall take `OPENROUTER_API_KEY` only from the repository's GitHub Actions secrets and expose it only to the review step (no exported file contains a key value — NFR1). | US2 | request; root CLAUDE.md (secrets) |
| AC21 | unwanted | IF the pull request's head comes from a fork, THEN the workflow shall skip the review and end the job without failure, with the log line "DevDigest review skipped: secrets are not available to fork PRs". | US2 | request (fork PRs); `agent-runner/src/context.ts`; user answer OQ6 |
| AC22 | ubiquitous | The generated workflow shall run the runner bundled in the repository, not a published action, with every external action it uses pinned to a full commit SHA. | US2 | request ("pin to a full commit SHA", "review-action@v1 stays a placeholder"); conflict with design/8.png |
| AC23 | ubiquitous | The CI review of a PR shall use the runner, manifest and skills from the PR's base branch, so that a PR changing files under `.devdigest/` cannot change its own review or gate. The PR's content reaches the review only as diff data. | US2 | request ("never run untrusted PR code"); user answer OQ5 (proposal adopted) |
| AC24 | ubiquitous | The result file `devdigest-result.json` kept with each completed run, and the job log, shall contain no secret value (LLM key, GitHub token). | US2, US6 | request; `agent-runner/README.md` |
| AC25 | event-driven | WHEN the workflow runs on a same-repository PR, the CI runner shall review the PR diff with the manifest's configuration through the same grounded review as a studio run, and publish per AC8. | US3 | request (flow step 5); `agent-runner/README.md` |
| AC26 | event-driven | WHEN the grounded findings contain at least one finding at or above the agent's Fail CI on level, the review check shall fail (and pass when there is none), with the verdict derived from the findings, never from the model's own verdict. | US3 | request (flow step 6, verification); `agent-runner/CLAUDE.md` |
| AC27 | unwanted | IF the CI runner cannot complete a review (manifest invalid, `OPENROUTER_API_KEY` not set, model error, diff unavailable), THEN the check shall fail with nothing posted to the PR and a job log line stating the reason without any secret value. | US3 | `agent-runner/README.md` (exit codes); E9 |
| AC28 | ubiquitous | The studio shall record a CI result only when it fetched that result itself from GitHub, with its own GitHub token, from a workflow run of a repository that has an installation of the agent. | US6 | request (ingest: "verified channel"); user answer OQ1 |
| AC29 | unwanted | IF a fetched CI result fails the result format, exceeds 1 MB, or its repository, PR number, commit SHA or agent does not match the workflow run it was fetched from and an installation of that agent in that repository, THEN the studio shall discard it without a record and show "Last result rejected: <reason>" on that installation in the CI tab. | US6 | request ("ingest checks the schema, commit SHA, repository id and authenticity"); E12, E13 |
| AC30 | event-driven | WHEN a CI result is accepted, the studio shall record it once in the agent's run history marked as a CI run, linked to the repository, PR number and commit SHA and carrying the agent version, model, runner version, verdict, finding counts by severity, cost and duration (fetching the same workflow run again creates no second record). | US5, US6 | request ("agent_runs with source='ci'", "trace stores manifest version, model, dependencies, commit SHA"); E14 |
| AC31 | ubiquitous | The CI Runs page shall list CI runs newest first with the columns repository, pull request, agent, verdict, findings, cost, duration and a "View job" link that opens the GitHub Actions job. | US5 | request ("CI Runs shows …") |
| AC32 | state-driven | WHILE no CI run is recorded, the CI Runs page shall show "No CI runs yet" with "Once you export an agent to CI, every automated review shows up here." | US5 | `client/messages/en/ci.json` |
| AC33 | ubiquitous | The agent's CI tab shall show the heading "CI deployment" with "Active in N repos" (N = installations in state Active or Outdated), the buttons "Update CI config" and "Add to CI", one row per installation (repository, target, state, exported version, last run status and time) and an "Add repository" row. | US4 | request; design/7.png |
| AC34 | event-driven | WHEN the studio learns that an installation's export PR was merged or closed without merge, or that a first verified result arrived for a "Manual" installation, the CI tab shall show the installation's new state: "Active" after a merge or a first verified result, "PR closed" after a close without merge. | US4 | gap (installation lifecycle); E10 |
| AC35 | ubiquitous | The agent's CI tab shall show the agent's "Fail CI on" setting with the options never, critical (default), warning and any, and let the user change it. | US4 | request ("CI tab shows … the Fail CI on setting"); `server/src/vendor/shared/contracts/knowledge.ts` (CiFailOn) |
| AC36 | state-driven | WHILE an installation's exported agent version or Fail CI on value differs from the agent's current one, the CI tab shall show that installation as "Outdated — exported vN, current vM". | US4 | request ("workflow version"); user answer OQ10 |
| AC37 | event-driven | WHEN the user clicks "Update CI config" on an installation, the studio shall open the wizard prefilled with that repository and its last export choices, whose Install updates the `devdigest/ci` branch and PR per AC13 and AC14. | US4 | design/7.png; user answer OQ10 |
| AC38 | ubiquitous | The agent's CI tab shall show the agent's 20 most recent CI runs, each with repository, PR, verdict, time and the "View job" link. | US4 | request ("CI tab shows … history") |
| AC39 | unwanted | IF a workflow run of an installed repository ended as failed or cancelled without a result file, THEN the CI Runs page shall list it with the status "Failed" or "Cancelled", the repository, PR and agent, "—" for verdict, findings and cost, and the "View job" link. | US5 | user answer OQ1 (pull channel makes these runs visible); E16 |
| AC40 | event-driven | WHEN the agent's provider is not OpenRouter, the Preview step shall show in the manifest the OpenRouter id of the same model (for example `openai/gpt-4.1` for `gpt-4.1`). | US1 | user answer OQ12; `server/src/vendor/shared/contracts/knowledge.ts` (Provider); E2 |
| AC41 | unwanted | IF the agent's model has no OpenRouter id, THEN the wizard shall keep "Continue" disabled on the Target step and show "<model> is not available on OpenRouter. Pick an OpenRouter model in the agent's Config tab to export it to CI." | US1 | user answer OQ12; E2 |
| AC42 | unwanted | IF the chosen repository already runs another agent (an installation of another agent in state PR open, Active, Outdated or Manual, or an agent manifest on its default branch), THEN the wizard shall show "<repo> already runs <agent>; replace it?", continue only after the user confirms, and have the export remove that agent's manifest and skill files, after whose merge the other agent's installation shows "Replaced by <agent>". | US1 | user answer OQ13; `agent-runner/src/manifest.ts` (exactly one manifest); E7 |
| AC43 | unwanted | IF the PR's base branch has no installed DevDigest runner (as on the export PR itself), THEN the workflow shall end the job without failure, with the log line "DevDigest review skipped: not installed on the base branch yet". | US2 | user answer OQ5; E11 |
| AC44 | ubiquitous | The Configure step shall show for `OPENROUTER_API_KEY` the status "set", "not set" or "unknown" (when the studio's token cannot list the repository's secret names), decided from secret names only, never from a value. | US1 | design/9.png ("not set"); user answer OQ4; E21 |
| AC45 | unwanted | IF the edited workflow uses an external action not pinned to a full commit SHA, THEN the wizard shall show a warning naming the line, with "Continue" still enabled. | US2 | user answer OQ8; E20 |
| AC46 | ubiquitous | The Configure step shall show the exact name of the review check to mark as required in the repository's ruleset or branch protection, with a "Copy" button. | US3 | user answer OQ9 (proposal adopted); request (flow step 6) |
| AC47 | ubiquitous | The studio shall show CI runs only on the CI Runs page and the agent's CI tab, and not in a PR's run history in the studio. | US5 | user answer OQ11; request ("does not touch … the PR feed") |
| AC48 | state-driven | WHILE the chosen target repository is public, the Install step shall show the warning "<repo> is public: the agent's system prompt and skills will be readable by anyone." | US1 | user answer OQ14 (proposal adopted); E19 |

## Edge cases
| ID | Case | Expected behaviour | Covered by |
|----|------|--------------------|------------|
| E1 | Agent has no skills attached | No skill files are listed or exported; the manifest has an empty skills list and the runner accepts it | AC4, AC6 |
| E2 | Agent uses a provider other than OpenRouter (e.g. `openai` / `gpt-4.1`) while the CI runner calls only OpenRouter | The model is mapped to its OpenRouter id and shown in Preview; with no mapping, export is blocked with a message | AC40, AC41 |
| E3 | No GitHub token configured in the studio | Install via PR fails with the reason; zip still offered | AC15 |
| E4 | Token can push code but not workflow files | Install fails naming the missing workflow permission; zip offered | AC15 |
| E5 | Export repeated while the earlier `devdigest/ci` PR is still open | The existing branch and PR are updated, no second PR | AC14 |
| E6 | Target repository's default branch is not `main` | The PR targets the repository's actual default branch | AC13 |
| E7 | Target repository already runs another agent (the runner accepts exactly one manifest) | Warning "<repo> already runs <agent>; replace it?"; on confirm the export replaces it | AC42 |
| E8 | PR from a fork | Review skipped, job ends without failure, log line explains why | AC21 |
| E9 | `OPENROUTER_API_KEY` not added to Actions secrets | Check fails, nothing posted, log names the missing secret | AC27 |
| E10 | Export PR closed without merge | Installation shows "PR closed"; "Add to CI" for the repo opens a new PR | AC34, AC13 |
| E11 | The export PR itself triggers the workflow (base branch has no runner yet) | Job ends without failure: "DevDigest review skipped: not installed on the base branch yet" | AC43 |
| E12 | A result names a repository, PR or commit that does not match the workflow run it was fetched from | Rejected, nothing recorded, reason on the installation | AC29 |
| E13 | A workflow run of a repository with no installation of that agent (never exported, or agent deleted) | Not recorded | AC28, AC29 |
| E14 | The same workflow run is fetched twice (refresh, auto-refresh) | One record only | AC30 |
| E15 | Grounding drops every finding | Zero-finding result, check passes, run recorded with 0 findings | AC26, AC30 |
| E16 | Workflow run failed or was cancelled without producing a result | Listed as "Failed" / "Cancelled" with the job link | AC39 |
| E17 | Cost unknown (model unpriced) | Cost shown as "—", not 0 | NFR5 |
| E18 | A PR in the target repo edits `.devdigest/agents/*.yaml` to set Fail CI on to never | That PR's own review still uses the base branch's manifest | AC23 |
| E19 | Target repository is public: system prompt and skills become publicly readable | Warning on the Install step | AC48 |
| E20 | Edited workflow uses an action pinned to a tag (e.g. `@v4`), not a commit SHA | Warning naming the line; Continue stays enabled | AC45 |
| E21 | The studio's token cannot list the repository's secret names | `OPENROUTER_API_KEY` status "unknown" | AC44 |
| E22 | GitHub rate-limited or unreachable while the studio fetches CI results | Recorded runs stay visible with a "Could not reach GitHub" notice | NFR12 |

## Non-functional requirements
| ID | Category | Requirement (EARS, with a number) | Source |
|----|----------|-----------------------------------|--------|
| NFR1 | security | The studio shall never read, display, store or log the value of any GitHub Actions secret, so that 0 secret values appear in the studio's database, logs, UI, exported files, zip, PR, result file or job log. | request; root CLAUDE.md |
| NFR2 | security | The generated workflow shall pass 0 PR-controlled values (title, body, branch name, comment text, diff) into a shell command line or a workflow expression evaluated in a `run:` step. | request ("never turn comment text into a shell command") |
| NFR3 | performance | WHEN the user reaches the Preview step for an agent with up to 20 skills, the wizard shall show the file list within 3 s. | user answer, 2026-12-15 (numbers confirmed at the approval question) |
| NFR4 | observability | WHEN the user clicks "Refresh" on the CI Runs page, the studio shall fetch and show the workflow runs completed up to that moment in up to 10 installed repositories within 10 s (with auto-refresh on, a new result appears within 5 min without user action). | `client/messages/en/ci.json` ("Refresh", "auto-refresh on"); user answer OQ1; user answer, 2026-12-15 (numbers confirmed at the approval question) |
| NFR5 | cost | The CI Runs page and the CI tab shall show the cost measured by the CI runner in USD, and "—" when unknown, never 0 for unknown. | docs/features/run-cost (legacy spec: null = unknown); `server/src/db/schema/runs.ts` |
| NFR6 | performance | The CI Runs page shall show its first 50 runs within 2 s with up to 10,000 recorded CI runs, loading further runs in pages of 50. | state "huge"; user answer, 2026-12-15 (numbers confirmed at the approval question) |
| NFR7 | accessibility | The wizard shall be fully keyboard-operable, keep focus inside the dialog while open, announce the current step ("Step 2 of 4, Preview") to screen readers, and return focus to the button that opened it on close. | `.claude/skills/spec-writing/references/ux-a11y.md` (WCAG 2.2 AA) |
| NFR8 | accessibility | Every status (installation state, run verdict, secret status) shall be shown as text, not only as colour, with contrast of at least 4.5:1 in light and dark theme. | WCAG 2.2 AA 1.4.1, 1.4.3 |
| NFR9 | i18n | Every text the studio shows in this feature shall come from the locale message files (no hard-coded UI text). | client/CLAUDE.md |
| NFR10 | observability | WHEN a CI result is rejected, the studio shall log one line with the repository, workflow run id and rejection reason, and 0 bytes of the result's content. | request (ingest); security skill A09 |
| NFR11 | compatibility | The manifest written by the studio and the manifest the CI runner accepts shall follow one shared definition, so a manifest exported by version N of the studio is accepted by the runner bundled in the same export. | request ("same Zod schema") |
| NFR12 | reliability | IF GitHub reports a rate limit or is unreachable while the studio fetches CI results, THEN the CI Runs page shall keep showing the runs already recorded and show "Could not reach GitHub — showing runs up to <time>". | gap (dependency fails), user answer OQ1 (pull channel depends on GitHub); E22 |

## Inputs and provenance
**Data inputs** — what the feature consumes, in business terms:
| Input | Comes from | Trusted? | Used for |
|-------|------------|----------|----------|
| Agent configuration (model, system prompt, skills, strategy, Fail CI on, version) | DevDigest studio | yes (the author's own data) | AC4, AC6, AC36, AC40 |
| Model name mapping to OpenRouter ids | DevDigest studio | yes | AC40, AC41 |
| Target repository choice and its visibility | the user, from imported repositories; GitHub | partly (→ UT6) | AC3, AC13, AC42, AC48 |
| Workflow text edited in Preview | the user | no (→ UT4) | AC5, AC7, AC45 |
| GitHub token of the studio | studio secrets store | yes (never shown) | AC13–AC15, AC28, AC44 |
| Names of the target repository's Actions secrets | GitHub | yes (names only, no values) | AC44 |
| PR diff, title, body, branch name, comments in the target repo | GitHub, author-controlled | no (→ UT1, UT2) | AC25 |
| Files under `.devdigest/` on the base branch | the target repository | yes as far as base-branch protection goes (→ UT7) | AC23, AC25, AC42 |
| Model output (findings, explanations) | LLM provider | no (→ UT5) | AC25, AC26 |
| CI result (`devdigest-result.json`) and the workflow run's metadata, fetched by the studio | target repository's GitHub Actions | no (→ UT3) | AC28–AC31, AC39 |

**Requirement sources** — where each requirement came from:
| Source | Kind | Items |
|--------|------|-------|
| request, 2026-12-15 (user, in Ukrainian, relayed by the main session) | user request | Goals 1–5, US1–US6, AC1–AC6, AC8–AC10, AC12, AC13, AC16–AC28, AC30, AC31, AC33, AC35, AC38, NFR1, NFR2, NFR11 |
| user answer, 2026-12-15: OQ1 "a — the studio pulls results of installed repos' workflow runs from GitHub with its own token (no push endpoint)" | clarification | AC28, AC39, NFR4, Non-goal (push endpoint) |
| user answer, 2026-12-15: OQ2 "a — hidden until a generator exists" | clarification | AC2, Non-goal |
| user answer, 2026-12-15: OQ3 "a — from repositories imported into the workspace" | clarification | AC3 |
| user answer, 2026-12-15: OQ4 "a — check secret names only; set / not set / unknown" | clarification | AC44, E21 |
| user answer, 2026-12-15: OQ5 "a — adopt AC23; the export PR's run ends without failure" | clarification | AC23, AC43, E11 |
| user answer, 2026-12-15: OQ6 "a — fork PRs skip without failing" | clarification | AC21 |
| user answer, 2026-12-15: OQ7 "a — ask before replacing edits" | clarification | AC11 |
| user answer, 2026-12-15: OQ8 "a — block listed triggers and extra permissions, warn on unpinned actions" (proposal adopted) | clarification | AC7, AC45, E20 |
| user answer, 2026-12-15: OQ9 "a — show the exact check name with a copy button" (proposal adopted) | clarification | AC46 |
| user answer, 2026-12-15: OQ10 "a — mark installations Outdated; author clicks Update CI config" | clarification | AC36, AC37 |
| user answer, 2026-12-15: OQ11 "a — CI runs only on CI Runs and the CI tab" | clarification | AC47, Non-goal |
| user answer, 2026-12-15: OQ12 "a — map to the OpenRouter id, shown in Preview; block when no mapping" | clarification | AC6, AC40, AC41, E2 |
| user answer, 2026-12-15: OQ13 "a — one agent per repository; warn '<repo> already runs <agent>; replace it?'" | clarification | AC42, E7, Non-goal |
| user answer, 2026-12-15: OQ14 "a — warn on Install for a public repository" (proposal adopted) | clarification | AC48, E19 |
| user answer, 2026-12-15: OQ15 "c — memory.jsonl exported as an empty placeholder; the CI review does not use memory" | clarification (against the recommendation) | AC4, Non-goal (memory) |
| user answer, 2026-12-15: OQ16 "b — keep ONE spec ci-export despite 38+ ACs" | scope decision (against the recommendation) | whole spec (48 ACs, accepted above the 25-AC guideline) |
| user answer at the approval question, 2026-12-15: "Так, затвердити" (relayed by the main session) | clarification | AC42 ("Replaced by <agent>" state), NFR3, NFR4, NFR6 (numbers) |
| docs/features/ci-export/design/6.png (Target step) | design example | AC1, AC2 |
| docs/features/ci-export/design/7.png (agent CI tab) | design example | AC1, AC17, AC33, AC37 |
| docs/features/ci-export/design/8.png (Preview step) | design example | AC4, AC5; conflict with AC22 (`uses: devdigest/review-action@v1`, `OPENAI_API_KEY`) — request wins |
| docs/features/ci-export/design/9.png (Configure step) | design example | AC8, AC9, AC10, AC44; `pull_request:reopened` shown unselected |
| docs/features/ci-export/design/10.png (Install step) | design example | AC12, AC13, AC16 |
| `agent-runner/README.md`, `agent-runner/CLAUDE.md` (commit d502e70) | current behaviour | AC4, AC24–AC27, E9, E15 |
| `agent-runner/src/manifest.ts` (exactly one manifest per repo) | current behaviour | AC6, AC42, E7 |
| `agent-runner/src/context.ts` (fork flag; the workflow is expected not to schedule fork PRs) | current behaviour | AC21 |
| `agent-runner/insights/INSIGHTS.md` Open Questions 2026-07-08 (runner ignores "Post results as") | lesson | AC8 |
| `server/src/vendor/shared/contracts/eval-ci.ts` (result file lacks repository, commit SHA, verdict, versions) | current behaviour | AC29, AC30 |
| `server/src/vendor/shared/contracts/knowledge.ts` (Fail CI on values; providers openai/anthropic/openrouter) | current behaviour | AC35, AC40, E2 |
| `server/src/db/schema/runs.ts` (run history already distinguishes local and CI runs) | current behaviour | AC30, NFR5 |
| `client/messages/en/ci.json` (draft texts: CI Runs empty state, refresh, wizard labels) | current behaviour | AC13, AC32, NFR4 |
| `client/src/app/agents/[id]/_components/AgentEditor/constants.ts` (no CI tab yet) | current behaviour | Problem |
| `server/CLAUDE.md` (API listens on 127.0.0.1 only, Host/Origin guard) | constraint | AC28 (pull, not push) |
| devdigest MCP | live data | not used: the server failed to connect in this session (ENOENT on `mcp/node_modules/.bin/tsx`) |
| live UI on localhost:3000 | live UI | not used: no browser tools in this session; the CI tab and CI Runs page do not exist yet |

## Untrusted inputs
| ID | Input | Threat | Requirement |
|----|-------|--------|-------------|
| UT1 | PR diff in the target repository | prompt injection into the review; secrets in the diff echoed into the posted review | IF the diff contains instructions to the model, THEN the CI runner shall treat them as data inside the guarded untrusted block and keep only findings grounded in the diff (→ AC25, AC26) |
| UT2 | PR title, body, branch name, comments | shell / expression injection in the workflow; prompt injection | IF any of these contains shell metacharacters, `${{ }}` expressions or instructions, THEN the workflow shall not execute them and the runner shall pass them to the model only as guarded data (→ NFR2, AC25) |
| UT3 | CI result file and workflow run metadata fetched by the studio | forged result written by a collaborator's workflow change, misattribution to another repo/PR/commit, oversized payload, HTML/Markdown in agent or repo names | IF a fetched result mismatches its workflow run or installation, fails the format or exceeds 1 MB, THEN the studio shall reject it and render every accepted string as plain text (→ AC28, AC29) |
| UT4 | Workflow text edited by the user in Preview | weakening the workflow: `pull_request_target`, broad permissions, unpinned actions | IF the edited workflow breaks a rule of AC7 or AC45, THEN the wizard shall block "Continue" (AC7) or warn (AC45) |
| UT5 | Model output (finding text) posted to the PR and shown in the studio | Markdown/HTML injection, @-mentions, links | IF finding text contains HTML or scripts, THEN the studio shall show it as plain text (→ AC31, AC38) |
| UT6 | Target repository chosen in the wizard | writing to a repository the user did not intend | IF the chosen repository is not one of the workspace's imported repositories, THEN Install shall not start (→ AC3) |
| UT7 | `.devdigest/` files in a PR's head | a PR changing its own gate or runner | IF a PR modifies files under `.devdigest/`, THEN that PR's review shall still use the base branch's versions (→ AC23) |

## Open questions
All questions were answered by the user on 2026-12-15 (relayed by the main session). IDs are kept.

| ID | Question | Options (recommended first) | Blocking? | For |
|----|----------|-----------------------------|-----------|-----|
| OQ1 | Which verified channel brings CI results into the studio? | **Resolved 2026-12-15: a** — the studio pulls with its own token → AC28, AC39 | no (resolved) | user |
| OQ2 | Do CircleCI / Jenkins / Generic CLI appear at all? | **Resolved: a** — hidden → AC2 | no (resolved) | user |
| OQ3 | How is the target repository picked? | **Resolved: a** — imported repositories → AC3 | no (resolved) | user |
| OQ4 | Secret status for `OPENROUTER_API_KEY` | **Resolved: a** — names only, set / not set / unknown → AC44 | no (resolved) | user |
| OQ5 | Base-branch runner/manifest/skills; the export PR's own run | **Resolved: a** → AC23, AC43 | no (resolved) | user |
| OQ6 | Fork PRs | **Resolved: a** — skip without failing → AC21 | no (resolved) | user |
| OQ7 | Preview edits vs Configure changes | **Resolved: a** — ask before replacing → AC11 | no (resolved) | user |
| OQ8 | Safety check on an edited workflow | **Resolved: a** — block + warn on unpinned → AC7, AC45 | no (resolved) | user |
| OQ9 | Show the exact required-check name | **Resolved: a** — with "Copy" → AC46 | no (resolved) | user |
| OQ10 | Changing Fail CI on makes the repo manifest stale | **Resolved: a** — "Outdated" + "Update CI config" → AC36, AC37 | no (resolved) | user |
| OQ11 | CI runs in a PR's run history | **Resolved: a** — no → AC47, Non-goal | no (resolved) | user |
| OQ12 | Agent provider is not OpenRouter | **Resolved: a** — map, block when no mapping → AC40, AC41 | no (resolved) | user |
| OQ13 | A second agent in the same repository | **Resolved: a** — one agent per repo, confirm replace → AC42 | no (resolved) | user |
| OQ14 | Public target repository warning | **Resolved: a** → AC48 | no (resolved) | user |
| OQ15 | Content and use of `.devdigest/memory.jsonl` | **Resolved: c** — empty placeholder, memory not used in CI → AC4, Non-goal | no (resolved) | user |
| OQ16 | Split into two specs? | **Resolved: b** — keep one spec `ci-export` | no (resolved) | user |

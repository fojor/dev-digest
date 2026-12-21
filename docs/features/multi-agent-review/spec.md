# Spec: Multi-Agent Review

Spec ID: multi-agent-review
Status: approved
Approved: 2026-12-15 — "Затвердити з рекомендаціями"
Supersedes: —
Date: 2026-12-15 · Packages: client, server · Author: spec-creator (with user answers, 2026-12-15, relayed by the main session)

## Problem and user

The user is a **reviewer** who runs DevDigest's reviewer agents (Security, Performance, Junior Mentor, …)
on a pull request and reads their findings before merging. Today the "Run Review" menu on the PR page
offers only "Run all enabled agents" or one agent at a time (current behaviour of the Run Review menu);
there is no way to run a chosen set. When three agents independently find the same bug, the PR page shows
it three times, once in each agent's review, with nothing saying they are the same issue — the reviewer
reads three identical findings and stops trusting the tool (request). The agents of one launch run one
after another, not at the same time (current behaviour of the review run), so a launch of three or more agents
means minutes of waiting; the reviewer can follow progress only per run on the PR page. DevDigest already
reserves a place for a "multi-agent run" that groups agent runs, but nothing creates one, and the
"Multi-Agent Review" screen named in the shell texts has no sidebar entry and no page. Who found each
finding is needed later by Export to CI and by per-agent statistics (request), so it has to be kept
explicitly and survive grouping.

## Goals / Non-goals

**Goals**
1. A reviewer launches any chosen set of 1 to all agents on one PR with one click after ticking them, from
   the PR page or from the Multi-Agent Review page.
2. An issue found by k agents of one multi-agent run appears as **one** grouped finding that names all k
   authors and keeps each author's original text.
3. During a multi-agent run, every agent's status is visible and changes without a page reload.
4. Every finding keeps its attribution — agent, agent run, multi-agent run — readable by other DevDigest
   features (Export to CI, per-agent statistics) after reload and restart.
5. The effect is measured: the same PR reviewed with one agent and with three agents, real numbers recorded
   (NFR4).

**Non-goals**
- The **Compose review** drawer (publishing a review to GitHub) — not touched (request).
- **Export to CI** itself and the **per-agent statistics** screen — separate features that read this
  feature's attribution (request: this feature merges first).
- The CI review path — the standalone CI runner that runs one agent from a checked-in manifest in the
  target repo's GitHub Actions and writes a CI result file. It already exists on this base (lab-07) and is
  not changed by this feature (request: boundaries; user answer, 2026-12-15).
- The Export to CI ingest that reads the CI runner's result — a separate feature.
- **Reply to author** in the finding detail — shown in the design, not requested; publishing to GitHub
  belongs to Compose review (user answer, 2026-12-15 → OQ5).
- Per-agent isolated working copies ("fan-out via worktrees" in the design header) — not a requirement;
  the header does not mention them (user answer, 2026-12-15 → OQ6).
- The **Learn** action — not shown in this feature: there is no Memory feature and no learn behaviour to
  trigger (user answer, 2026-12-15 → OQ4).
- A reason text for "did not flag" — agents do not explain what they did not flag (user answer, 2026-12-15 → OQ7).
- Agents debating or judging each other: no agent's output is given to another agent.
- Changing reviewer agent prompts.
- API, contract, event and storage design — implementation-planner.

## User stories

- **US1** — As a reviewer on a PR page, I want to tick which agents to run and launch them together, so that
  I get the specialised reviews I need in one go. → AC1, AC2, AC3, AC4, AC5, AC31, AC36, AC37
- **US2** — As a reviewer, I want a Multi-Agent Review page where I pick a PR and agents and see the
  estimated time and cost before launching, so that I decide knowingly. → AC6, AC7, AC8, AC9, AC10, AC11, AC12
- **US3** — As a reviewer waiting for a multi-agent run, I want each agent's live status and its trace, so that
  I know what is happening and why an agent failed. → AC13, AC14, AC15, AC16, AC17, AC18, AC19, AC40
- **US4** — As a reviewer, I want similar findings from different agents grouped while keeping each author and
  original text, so that I read one issue once and still know who found it. → AC20, AC21, AC23, AC32, AC33
- **US5** — As a reviewer, I want to see, per code location, each agent's verdict including "did not flag",
  with a "Show only conflicts" filter, so that I see where the agents disagree. → AC24, AC25, AC26
- **US6** — As a reviewer, I want to compare the agents' results side by side (Columns) and in depth
  (Tabs + detail) and act on a finding there, so that I finish the review on one page. → AC27, AC28, AC29, AC30, AC34, AC38, AC39
- **US7** — As a maintainer of a DevDigest feature that consumes review results (Export to CI, per-agent
  statistics), I want every finding's attribution kept, so that I can tell which agent found what. → AC22, AC16, AC35

## Workflow

```mermaid
flowchart TD
  A["Reviewer opens Run Review on the PR page — AC1"] --> B["Ticks agents — AC3, AC5"]
  C["Reviewer opens Multi-Agent Review — AC6"] --> D{"PR selected?"}
  D -- no --> E["'Pick a pull request first' — AC7"]
  D -- yes --> F["Agent cards with estimates — AC8 to AC11"]
  F --> G{"At least 1 agent ticked?"}
  B --> G
  G -- no --> H["Run button disabled — AC2"]
  G -- yes --> I["Run multi-agent review (N) — AC4"]
  I --> J["Results page with live statuses — AC12, AC17"]
  J --> K{"Every agent finished?"}
  K -- no --> J
  K -- yes --> L["Grouped findings, 'All findings' tab and 'Where agents disagree' — AC20 to AC26, AC32, AC33"]
```
The reviewer's path from either launch point to the results; covers US1, US2, US3, US4, US5, AC1–AC12, AC17, AC20–AC26, AC32, AC33.

```mermaid
stateDiagram-v2
  [*] --> Running : multi-agent run started (AC4)
  Running --> Done : agent's review saved (AC17)
  Running --> Failed : model error, timeout or diff not loaded (AC17, E4, E5)
  Running --> Cancelled : reviewer cancels this agent (E8)
  Running --> Failed : server restarted mid-run (E7)
  Done --> [*]
  Failed --> [*]
  Cancelled --> [*]
  note right of Failed : never changes the state of another agent of the run (AC14)
```
The states of one agent run inside a multi-agent run, as the results page shows them; covers AC14, AC17, E4, E5, E7, E8.

```mermaid
sequenceDiagram
  actor Reviewer
  participant UI as DevDigest UI
  participant MR as Multi-agent run
  participant A as Agent run A
  participant B as Agent run B
  participant LLM as LLM provider
  Reviewer->>UI: Run multi-agent review (2)
  UI->>MR: start with the ticked agents only (AC4)
  MR->>MR: prepare PR diff and intent once (AC13)
  par same time (AC15)
    MR->>A: review with the shared diff and intent
    A->>LLM: prompt
  and
    MR->>B: review with the shared diff and intent
    B->>LLM: prompt
  end
  A-->>UI: status Done, score, findings (AC17)
  B-->>UI: status Failed with reason, A unaffected (AC14)
  UI->>Reviewer: grouped findings and disagreements, no model call (AC20, AC24, NFR2)
```
Who takes part in one multi-agent run, in business terms; covers AC4, AC13–AC15, AC17, AC20, AC24, NFR2.

## Acceptance criteria (EARS)

**B/R** = Build vs reuse. **BUILD** — new behaviour. **REUSE** — the product already does this; the
requirement fixes that it keeps doing so inside this feature (do not rewrite). **BUILD+REUSE** — new
behaviour on top of an existing mechanism (named in the requirement).

| ID | Pattern | B/R | Requirement | Story | Source |
|----|---------|-----|-------------|-------|--------|
| AC1 | event-driven | BUILD | WHEN the reviewer opens the "Run Review" menu on the PR page, the menu shall show the heading "PICK AGENTS TO RUN" with one checkbox per agent of the workspace, each labelled with the agent's name and its estimated time (AC9), followed by "Clear", "Run multi-agent review (N)" — N being the number of ticked agents — and "Configure agents…" (REUSE: opens the Agents page as today). | US1 | request; design pr-page-agent-picker.png |
| AC2 | state-driven | BUILD | WHILE no agent is ticked or no pull request is selected, the "Run multi-agent review (N)" button on the PR page and on the Configure run page shall be disabled. | US1, US2 | request; design pr-page-agent-picker.png, configure-run-selected.png |
| AC3 | event-driven | BUILD | WHEN the reviewer clicks "Clear" in the picker, the picker shall untick every agent. | US1 | design pr-page-agent-picker.png |
| AC4 | event-driven | BUILD+REUSE | WHEN the reviewer clicks "Run multi-agent review (N)", DevDigest shall start one agent run for each ticked agent and for no other agent, on the selected PR, all belonging to one new multi-agent run (REUSE: the existing review run of an agent). | US1, US2 | request ("the UI only passes the chosen set of agents") |
| AC5 | event-driven | BUILD | WHEN the picker or the agent list of the Configure run page opens, DevDigest shall tick every enabled agent and show every disabled agent unticked with the hint "disabled". | US1, US2 | current behaviour (Run Review menu lists disabled agents too; "Run all" takes enabled ones); user answer, 2026-12-15 (OQ8) |
| AC6 | event-driven | BUILD | WHEN the reviewer clicks "Multi-Agent Review" in the sidebar, DevDigest shall open the "Run a Multi-Agent Review" page with step 1 "Pull request" (a selector of the active repository's pull requests) and step 2 "Agents to run". | US2 | request; design configure-run-empty.png |
| AC7 | state-driven | BUILD | WHILE no pull request is selected on the Configure run page, step 2 shall show the empty state "Pick a pull request first" with "Choose which PR to review above, then select the agents to run on it.". | US2 | design configure-run-empty.png (the mockup shows the button enabled — resolved to disabled by AC2, E18) |
| AC8 | event-driven | BUILD | WHEN a pull request is selected on the Configure run page, step 2 shall show one card per agent with a checkbox, the agent's name, the agent's description and its estimated time and cost, plus a "Select all" action that ticks every agent. | US2 | request; design configure-run-selected.png; user answer, 2026-12-15 (OQ9: description, not the last summary) |
| AC9 | ubiquitous | BUILD | An agent's estimated time and estimated cost shall be the averages of the duration and of the known cost of that agent's last 10 completed agent runs on any PR of the workspace. | US1, US2 | request ("estimate based on past runs"); user answer, 2026-12-15 (OQ11: last 10, any PR) |
| AC10 | unwanted | BUILD | IF an agent has no completed agent run, or none with a known cost, THEN its card and picker row shall show "no estimate" in place of the missing time or cost. | US2 | E2 |
| AC11 | ubiquitous | BUILD | The Configure run page shall show next to the run button the total estimate "≈ <time> · $<cost> · parallel fan-out", where <cost> is the sum of the ticked agents' estimated costs and <time> is the longest ticked agent's estimated time. | US2 | design configure-run-selected.png (≈ 8.2s = longest, $0.20 = sum); user answer, 2026-12-15 (OQ1: total time = the longest agent) |
| AC12 | event-driven | BUILD | WHEN a multi-agent run is started from the PR page or from the Configure run page, DevDigest shall open the results page of that multi-agent run, whose address stays valid after a page reload. | US2, US3 | design results-columns.png; user answer, 2026-12-15 (OQ13) |
| AC13 | ubiquitous | REUSE | DevDigest shall prepare the PR diff and the PR intent once per multi-agent run and give that same diff and intent to every agent run of it. | US3 | request; current behaviour (review run prepares diff and intent once for every queued agent) |
| AC14 | unwanted | REUSE | IF one agent run of a multi-agent run fails or is cancelled, THEN every other agent run of that multi-agent run shall continue and finish with its own result. | US3 | request (user AC "one failure does not cancel the others"); current behaviour (per-agent failures are isolated) |
| AC15 | ubiquitous | BUILD | The agent runs of one multi-agent run shall run at the same time, so that the multi-agent run's wall-clock time excluding the shared preparation does not exceed the longest agent run plus 5 s. | US3 | request ("parallel execution"); design "parallel fan-out"; 5 s margin = spec-creator proposal; conflict with current behaviour (agents run one after another) resolved by user answer, 2026-12-15 (OQ1: "real parallel", BUILD) |
| AC16 | ubiquitous | BUILD | Every agent run started by "Run multi-agent review (N)" shall belong to exactly one multi-agent run that records its PR, its start time and its agent runs, kept across page reloads and server restarts. | US3, US7 | request ("grouping of runs under one parent run") |
| AC17 | state-driven | BUILD+REUSE | WHILE the results page is open, each agent's column and tab shall show that agent run's current status as the text "Running", "Done", "Failed" or "Cancelled" — with score, time, cost and finding count when Done and the failure reason when Failed — and update it without a page reload (REUSE: the existing live run events). | US3 | request (user AC "each agent's status updates during the run"); design results-columns.png |
| AC18 | event-driven | REUSE | WHEN the reviewer clicks "View trace" in an agent's column or tab, DevDigest shall open that agent run's existing run trace drawer, on its Live log while the agent run is in progress. | US3 | request (reuse Live Log and Run Trace); design results-columns.png |
| AC19 | ubiquitous | REUSE | The run trace of every agent run of a multi-agent run shall show its input and output tokens, its cost, and the grounding gate result with the title and reason of every finding the gate dropped. | US3 | request (user AC "the trace explains tokens, cost and the grounding gate decision"); current behaviour (trace stats + "grounding dropped" log lines) |
| AC20 | event-driven | BUILD | WHEN the agent runs of a multi-agent run produce findings by different agents on the same file with overlapping line ranges and the same category, the results page shall show them as one grouped finding. | US4 | request ("same file, overlapping line ranges, similar substance"); user answer, 2026-12-15 (OQ2: similar substance = same category, deterministic, no LLM) |
| AC21 | ubiquitous | BUILD | A grouped finding shall name every agent that found it and let the reviewer open each agent's original finding — title, severity, category, confidence, explanation and suggested fix — unchanged. | US4 | request (user AC "the authors and the original text are available") |
| AC22 | ubiquitous | BUILD | Each finding shall keep its attribution — its agent, its agent run and, when it has one, its multi-agent run — unchanged by grouping, after a page reload and a server restart, and available to other DevDigest features. | US7 | request (Export to CI ingest and per-agent statistics read it; merge order) |
| AC23 | ubiquitous | BUILD | In Columns and Tabs mode, a finding that belongs to a grouped finding shall show "Also found by <agent names>" listing the other agents of the group. | US4 | request ("without deduplication the user reads three identical findings"); user answer, 2026-12-15 (OQ3: marker + "All findings" tab) |
| AC24 | ubiquitous | BUILD | The results page shall show a "WHERE AGENTS DISAGREE" block with one row per issue (a grouped finding or an ungrouped finding) showing its file, line and title, and for every agent of the multi-agent run its verdict: the severity it gave, "did not flag" when it finished as Done without flagging the issue, or "failed" or "cancelled" when it has no result. | US5 | request; design results-columns.png (rows list only agents of this run, E18, E19); user answer, 2026-12-15 (OQ7: no reason under "did not flag") |
| AC25 | state-driven | BUILD | WHILE "Show only conflicts" is on, the "WHERE AGENTS DISAGREE" block shall show only issues where at least two Done agents differ — one flagged it and another did not, or they gave different severities. | US5 | request; design results-columns.png (toggle off by default) |
| AC26 | unwanted | BUILD | IF fewer than two agent runs of the multi-agent run are Done, THEN the "WHERE AGENTS DISAGREE" block shall show "Needs at least two finished agents to compare" in place of rows. | US5 | E6, E16 |
| AC27 | ubiquitous | BUILD | In Columns mode, the results page shall show one column per agent of the run with the agent's name, status (AC17), score, time, cost, its findings as title with file and line, its finding count and "View trace". | US6 | request; design results-columns.png |
| AC28 | ubiquitous | BUILD | In Tabs mode, the results page shall show one tab per agent labelled with its name and score, and for the chosen tab the agent's summary card (score, summary, time, cost, "View trace") followed by its findings as expandable cards. | US6 | request; design results-tabs-detail.png |
| AC29 | event-driven | BUILD+REUSE | WHEN the reviewer expands a finding in Tabs mode, the finding shall show its category, confidence, explanation, suggested fix and the actions "Accept", "Dismiss" and "Turn into eval case", and no "Learn" or "Reply to author" action (REUSE: the PR page's finding card content and its Accept, Dismiss and Turn into eval case actions). | US6 | request; design results-tabs-detail.png; current behaviour (PR page card has Accept, Dismiss, Turn into eval case); user answer, 2026-12-15 (OQ4: hide Learn; OQ5: Reply to author out of scope) |
| AC30 | ubiquitous | BUILD | The results page header shall show the PR number and title and the line "<N> agents · parallel · <time> total · $<cost>", where <time> is the multi-agent run's measured wall-clock time and <cost> is the sum of the agent runs' known costs, followed by "partial" when any agent run's cost is unknown. | US3, US6 | design results-columns.png; E20; user answer, 2026-12-15 (OQ6: no "fan-out via worktrees") |
| AC31 | unwanted | REUSE | IF the workspace has no agents, THEN the picker and step 2 of the Configure run page shall show "No agents yet — create one" linking to the Agents page. | US1 | current behaviour (Run Review menu); E1 |
| AC32 | unwanted | BUILD | IF a finding of one agent qualifies for grouping (AC20) with two or more findings of another agent, THEN DevDigest shall group it only with the finding that shares the most lines with it, and on a tie with the one whose start line is nearest, so that each finding belongs to at most one grouped finding. | US4 | user answer, 2026-12-15 (OQ2 option a, which included this pairing rule); current behaviour (eval-pipeline's location matching) |
| AC33 | ubiquitous | BUILD | In Tabs mode, the results page shall show before the agent tabs an "All findings" tab listing one entry per issue — a grouped finding or an ungrouped finding — with its title, severity, file and line and the names of every agent that found it. | US4 | user answer, 2026-12-15 (OQ3: "marker + All tab") |
| AC34 | event-driven | BUILD+REUSE | WHEN the reviewer accepts or dismisses a finding that belongs to a grouped finding, DevDigest shall record the same decision on every original finding of that group (REUSE: the existing Accept and Dismiss decisions of a finding). | US6 | user answer, 2026-12-15 (OQ15) |
| AC35 | ubiquitous | BUILD | Each finding's attribution shall include the agent's name as it was when the agent run started, shown unchanged after the agent is renamed and followed by "(deleted)" after the agent is deleted. | US7 | user answer, 2026-12-15 (OQ12 option a); current behaviour on the lab-07 base (the CI runner identifies the agent only by its name, `agent-runner/src/run.ts:146`) |
| AC36 | state-driven | BUILD | WHILE a multi-agent run is being started after a click on "Run multi-agent review (N)", that button shall be disabled, so that one click starts at most one multi-agent run. | US1, US2 | user answer, 2026-12-15 (OQ10); E9 |
| AC37 | unwanted | BUILD | IF the reviewer starts a multi-agent run on a PR that already has a multi-agent run in progress, THEN DevDigest shall start no new run and show "A multi-agent review is already running for this PR" with a link to that run's results page. | US1, US2 | user answer, 2026-12-15 (OQ10); E9 |
| AC38 | unwanted | BUILD | IF an agent's name does not fit its column, tab, picker row or card, THEN the results page, the picker and the Configure run page shall show it truncated, with the full name on hover and keyboard focus. | US6 | user answer, 2026-12-15 (OQ14); E17 |
| AC39 | unwanted | BUILD | IF the agent columns of a multi-agent run do not fit the page width in Columns mode, THEN the results page shall keep one column per agent side by side and scroll them horizontally. | US6 | user answer, 2026-12-15 (OQ14); E17 |
| AC40 | ubiquitous | BUILD | The run history on the PR page shall show, on every agent run that belongs to a multi-agent run, a link "Open multi-agent results" that opens that multi-agent run's results page. | US3 | user answer, 2026-12-15 (OQ16) |

## Edge cases

| ID | Case | Expected behaviour | Covered by |
|----|------|--------------------|------------|
| E1 | The workspace has no agents | "No agents yet — create one" linking to Agents | AC31 |
| E2 | An agent has never run, or only with an unpriced model | "no estimate" for the missing value; the total estimate ignores it | AC10 |
| E3 | The PR is merged or closed | The picker keeps today's "merged/closed" warning and still allows the run | NFR7 |
| E4 | The PR diff cannot be loaded | Every agent run of the multi-agent run shows "Failed" with the same reason (shared preparation failed) | AC17, AC13 |
| E5 | One agent's model call errors or times out | That agent shows "Failed" with the reason; the others continue | AC14, AC17 |
| E6 | Every agent run fails | Every column shows "Failed"; the disagreement block shows its "Needs at least two…" message; total cost "partial" if unknown | AC17, AC26, AC30 |
| E7 | The server restarts mid-run | After restart the orphaned agent runs show "Failed" (current reaper behaviour); the live log of that run is lost; the grouping survives | AC16, AC17 |
| E8 | The reviewer cancels one agent run (existing cancel on the PR page) | Its column shows "Cancelled"; the others continue | AC14, AC17 |
| E9 | A second multi-agent run is started on the same PR while one is in progress, or the run button is double-clicked | One launch per click (button disabled while starting); a second run on the same PR is refused with "A multi-agent review is already running for this PR" and a link | AC36, AC37 |
| E10 | An agent is renamed or deleted after the run | Its findings keep the agent's run-time name; "(deleted)" is added after deletion | AC35 |
| E11 | An agent finishes with no findings, or the grounding gate drops all of them | Column shows 0 findings; it counts as "did not flag" for every issue; its trace explains the drops | AC17, AC19, AC24 |
| E12 | Two findings of the same agent overlap | Never grouped with each other — grouping is only across agents | AC20 |
| E13 | One finding overlaps two findings of another agent | Grouped only with the one sharing the most lines (tie: nearest start line); each finding in at most one group | AC32 |
| E14 | A multi-agent run of one agent | Allowed; no grouping; the disagreement block shows its "Needs at least two…" message | AC2, AC26 |
| E15 | Agent runs made before this feature | Not part of any multi-agent run; the PR page shows them as today | NFR7 |
| E16 | Only one agent finished, the rest failed | Disagreement block shows its "Needs at least two…" message | AC26 |
| E17 | Long agent names, 10 or more agents in one run | Names truncated with the full name on hover and focus; Columns scroll horizontally | AC38, AC39 |
| E18 | The design shows the run button enabled with no PR selected, and an agent that was not ticked (Architecture) inside "Where agents disagree" | Mockup sample data; the button is disabled (AC7) and rows list only agents of this run (AC24) | AC7, AC24 |
| E19 | The design shows Security "did not flag" at the location where its own column has a finding | Mockup sample data; a verdict always follows the agent's actual findings | AC24 |
| E20 | One or more agent runs have an unknown cost | Header total = sum of known costs, marked "partial" | AC30 |
| E21 | Accept or Dismiss on a grouped finding | The decision is recorded on every original of the group | AC34 |
| E22 | Accept or Dismiss on the results page, then the PR page is opened | The same finding shows the same decision (one finding, two views) | AC29 |

## Non-functional requirements

| ID | Category | B/R | Requirement (EARS, with a number) | Source |
|----|----------|-----|-----------------------------------|--------|
| NFR1 | performance | BUILD+REUSE | WHEN an agent run's status changes, the results page shall show the new status within 2 s, without a page reload. | request ("live statuses"); 2 s = spec-creator proposal |
| NFR2 | cost | BUILD | The grouping of findings and the "WHERE AGENTS DISAGREE" block shall make zero model calls. | user answer, 2026-12-15 (OQ2: "deterministic, no LLM") |
| NFR3 | cost | BUILD | The multi-agent run shall make the same number of model calls per agent as a single-agent run of that agent on the same PR. | request ("diff and intent prepared once") |
| NFR4 | observability | BUILD | Before the feature's status becomes implemented, the same PR shall be reviewed once with one agent and once with three agents through this feature, and for each the measured wall-clock time, each agent's time, total cost, total tokens, raw finding count and grouped finding count shall be recorded unadjusted in the feature's implementation record. | request ("control measurement; record the actual numbers, do not fit them to 3×") |
| NFR5 | accessibility | BUILD | Every status, verdict and severity on the results page shall be conveyed by text in addition to color, and every checkbox, the "Show only conflicts" toggle, the Columns / Tabs switch and the agent tabs shall be operable by keyboard with a visible focus and an accessible name. | WCAG 2.2 AA (spec-writing ux-a11y) |
| NFR6 | accessibility | BUILD | WHEN an agent run's status changes, the results page shall announce the change to screen readers without moving focus. | WCAG 2.2 AA 4.1.3 |
| NFR7 | compatibility | REUSE | The PR page's existing run history, run statuses, merged/closed warning, cancel action and the Compose review drawer shall behave as before this feature for every agent run, grouped or not. | request (Compose review untouched); current behaviour |
| NFR8 | i18n | BUILD | Every new text the user sees shall come from the client's message files, with English provided. | client CLAUDE.md |
| NFR9 | security | REUSE | The results page, the run trace and the logs shall never show an API key or secret from DevDigest's configuration. | root CLAUDE.md |

## Inputs and provenance

**Data inputs**
| Input | Comes from | Trusted? | Used for |
|-------|------------|----------|----------|
| Agents of the workspace (name, description, enabled, model) | DevDigest configuration, typed by the local user | yes — local user's own data | AC1, AC5, AC8, AC31 |
| Past agent runs (duration, cost) | DevDigest's run history | yes — computed by DevDigest | AC9–AC11 |
| Pull requests of the active repository (number, title) | GitHub | no (→ UT2) | AC6, AC30 |
| PR diff and PR intent | GitHub via the cloned repository; intent derived from PR text | no (→ UT5) | AC13 |
| Findings (title, explanation, suggested fix, file, lines, severity, category, confidence) | LLM output driven by the PR content | no (→ UT1, UT3) | AC17, AC20–AC29 |
| Run trace and live log | LLM output and PR content | no (→ UT4) | AC18, AC19 |
| Finding decisions (Accept, Dismiss, Turn into eval case) | the reviewer | yes | AC29 |

**Requirement sources**
| Source | Kind | Items |
|--------|------|-------|
| request, 2026-12-15 (relayed by the main session, translated from Ukrainian) | user request | Problem, Goals, US1–US7, AC1–AC4, AC6, AC12–AC24, AC27–AC29, AC33, NFR3, NFR4, NFR7, B/R marking |
| docs/features/multi-agent-review/design/pr-page-agent-picker.png | design example | AC1–AC3 |
| docs/features/multi-agent-review/design/configure-run-empty.png | design example | AC6, AC7, E18 |
| docs/features/multi-agent-review/design/configure-run-selected.png | design example | AC2, AC8, AC11 |
| docs/features/multi-agent-review/design/results-columns.png | design example | AC12, AC17, AC18, AC24, AC25, AC27, AC30, E18, E19, OQ6, OQ7 |
| docs/features/multi-agent-review/design/results-tabs-detail.png | design example | AC28, AC29, OQ4, OQ5 |
| Run Review menu on the PR page (`client/src/app/repos/[repoId]/pulls/[number]/_components/RunReviewDropdown/RunReviewDropdown.tsx:52-80`) | current behaviour | AC5, AC31, E3 |
| Review run start (`server/src/modules/reviews/application/service.ts:55-66`, `:112-145`) — one agent or all enabled, no chosen set | current behaviour | AC4, Problem |
| Review run execution (`server/src/modules/reviews/application/run-executor.ts:73-116`) — diff and intent once, agents one after another, per-agent failures isolated, diff failure fails every run | current behaviour | AC13, AC14, AC15, E4 |
| Multi-agent run record exists with no writer (`server/src/db/schema/runs.ts:79-88`) | current behaviour | AC16, Problem |
| Run trace stats and grounding log (`reviewer-core/src/review/run.ts:229-234`, trace contract `RunStats`) | current behaviour | AC19 |
| PR page finding card actions (`…/_components/FindingCard/FindingCard.tsx:98-122`); finding actions on the server handle only accept and dismiss (`server/src/modules/reviews/application/findings.ts:7-10`) | current behaviour | AC29, OQ4, OQ5 |
| Location matching of eval-pipeline (`server/src/modules/eval/domain/scoring.ts:10-40`: same normalised path + overlapping closed line ranges) — the only existing "same file, overlapping lines" heuristic; no "similar substance" comparison exists | current behaviour | AC20, OQ2, E13 |
| Sidebar has no "Multi-Agent Review" entry (`client/src/vendor/ui/nav.ts:21-39`), the label exists in shell texts | current behaviour | AC6, Problem |
| Server restart marks running agent runs failed (`server/src/modules/reviews/infrastructure/queries/run.repo.ts:108`) | current behaviour | E7 |
| docs/features/run-cost/spec.md (legacy) — "unknown cost" = null, not zero | related spec | AC10, AC30, E20 |
| devdigest MCP — failed to connect in this session (ENOENT on the MCP server's tsx binary); no live agents, findings or PR data used | live data (unavailable) | — |
| Live UI — not inspected (browser tools not available in this session) | live UI (unavailable) | — |
| WCAG 2.2 AA via `.claude/skills/spec-writing/references/ux-a11y.md` | standard | NFR5, NFR6 |
| user answer, 2026-12-15: "Справжній паралельний" (real parallel; total time estimate = longest agent) | clarification | AC11, AC15 (OQ1) |
| user answer, 2026-12-15: "Та сама категорія" (same file + overlapping lines + same category, deterministic, no LLM) | clarification | AC20, AC32, NFR2, E13 (OQ2) |
| user answer, 2026-12-15: "Позначка + вкладка All" ("Also found by …" marker + an "All findings" tab) | clarification | AC23, AC33 (OQ3) |
| user answer, 2026-12-15: "Приховати" (Learn is not shown) | clarification | AC29, Non-goals (OQ4) |
| user answer, 2026-12-15: "Reply to author" and "fan-out via worktrees" out of scope | clarification | AC29, AC30, Non-goals (OQ5, OQ6) |
| user answer, 2026-12-15: Accept / Dismiss on a grouped finding applies to every original | clarification | AC34, E21 (OQ15) |
| user answer, 2026-12-15: keep one spec (grouping and attribution merge together and first) | clarification | OQ17 |
| user answer, 2026-12-15: "так, онови спеку" — attribution keeps the agent's run-time name, "(deleted)" after deletion | clarification | AC35, E10 (OQ12) |
| user answer, 2026-12-15: "Затвердити з рекомендаціями" (approve with the recommendations for OQ7, OQ8, OQ9, OQ10, OQ11, OQ13, OQ14, OQ16) | clarification · approval | AC5, AC8, AC9, AC12, AC24, AC36–AC40, E9, E17 |
| CI runner on the lab-07 base (commit d502e70; `agent-runner/src/run.ts:146`, `agent-runner/src/artifact.ts`) — runs one agent in GitHub Actions and identifies it in its result only by name | current behaviour | AC35, Non-goals |

## Untrusted inputs

| ID | Input | Threat | Requirement |
|----|-------|--------|-------------|
| UT1 | Finding title, explanation and suggested fix (LLM output steered by the PR diff) | HTML / script / Markdown injection on the results page | IF a finding's text contains HTML, script or a link with a scheme other than http or https, THEN the results page shall render it as inert text, the same way the PR page renders findings today (→ AC21, AC27–AC29) |
| UT2 | PR title in the PR selector and the results header (GitHub) | HTML injection, very long text | IF a PR title contains markup or exceeds 200 characters, THEN DevDigest shall show it as plain text truncated with the full title available on hover (→ AC6, AC30) |
| UT3 | File path and line numbers of a finding (LLM output) | path-like text used to build links outside the PR | IF a finding's file is not a file of the PR's repository, THEN DevDigest shall show the path as plain text without a link (→ AC24, AC27) |
| UT4 | Run trace raw output and live log lines (LLM output, PR content) | injection into the drawer | IF a trace or log line contains markup, THEN the run trace drawer shall show it as plain text, as it does today (→ AC18, AC19) |
| UT5 | PR diff and PR text read by every agent | prompt injection that tells an agent to influence other agents or the grouping ("mark this as agreed", "ignore other agents") | IF the PR content contains instructions aimed at the review, THEN DevDigest shall still give no agent the output of another agent, and shall compute grouping and disagreements only from the saved findings, without a model (→ AC20, AC24, NFR2) |

## Open questions

| ID | Question | Options (recommended first) | Blocking? | For |
|----|----------|-----------------------------|-----------|-----|
| ~~OQ1~~ | resolved (2026-12-15, user answer: "Справжній паралельний" — real parallel execution, BUILD; total time estimate = the longest agent) | → AC11, AC15 | — | — |
| ~~OQ2~~ | resolved (2026-12-15, user answer: "Та сама категорія" — same file + overlapping line ranges + same category, deterministic, no LLM; pairing by most shared lines, then nearest start line) | → AC20, AC32, NFR2 | — | — |
| ~~OQ3~~ | resolved (2026-12-15, user answer: "Позначка + вкладка All" — "Also found by …" marker in Columns and Tabs plus an "All findings" tab) | → AC23, AC33 | — | — |
| ~~OQ4~~ | resolved (2026-12-15, user answer: "Приховати" — Learn is not shown; differs from the spec-creator recommendation "disabled with tooltip") | → AC29, Non-goals | — | — |
| ~~OQ5~~ | resolved (2026-12-15, user answer: "Reply to author" out of scope) | → AC29, Non-goals | — | — |
| ~~OQ6~~ | resolved (2026-12-15, user answer: "fan-out via worktrees" out of scope; header "N agents · parallel · time · cost") | → AC30, Non-goals | — | — |
| ~~OQ7~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": "did not flag" is shown without a reason) | → AC24 | — | — |
| ~~OQ8~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": every enabled agent ticked, disabled ones listed unticked) | → AC5 | — | — |
| ~~OQ9~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": the card shows the agent's description) | → AC8 | — | — |
| ~~OQ10~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": button disabled while starting; a second multi-agent run on a PR with one in progress is refused with a message and a link) | → AC36, AC37, E9 | — | — |
| ~~OQ11~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": last 10 completed runs of the agent on any PR) | → AC9 | — | — |
| ~~OQ12~~ | resolved (2026-12-15, user answer: option a — keep the agent's run-time name, "(deleted)" after deletion; Export to CI's CI result identifies the agent by name) | → AC35, E10 | — | — |
| ~~OQ13~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": open the results page after Run) | → AC12 | — | — |
| ~~OQ14~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": long names truncated with the full name on hover; Columns scroll horizontally) | → AC38, AC39, E17 | — | — |
| ~~OQ15~~ | resolved (2026-12-15, user answer: Accept / Dismiss on a grouped finding applies to every original of the group, recorded on each original) | → AC34 | — | — |
| ~~OQ16~~ | resolved (2026-12-15, user answer "Затвердити з рекомендаціями": a link "Open multi-agent results" on grouped runs in the PR page's run history) | → AC40 | — | — |
| ~~OQ17~~ | resolved (2026-12-15, user answer: keep one spec (34 ACs at the time, 35 after OQ12) — run grouping and attribution merge together and first, before Export to CI) | — | — | — |

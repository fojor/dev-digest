# Spec: Project Context

Spec ID: project-context
Status: approved
Approved: 2026-12-04 — "Approve"
Supersedes: —
Date: 2026-12-04 · Packages: client, server, reviewer-core · Author: spec-creator (with user answers, 2026-12-04, two rounds)

## Problem and user
A **reviewer-agent owner** (the developer who sets up DevDigest agents and skills for a repository) wants
reviews to respect the project's own rules: PRDs, specs, architecture invariants and incident lessons that
already live as Markdown in the repo (`specs/`, `docs/`, `insights/`, READMEs and others). Today an agent only sees its system
prompt, its skills, repo-intel context and the diff, so a PR that breaks a documented invariant (e.g.
"module `api/` never imports `db/` directly") passes unless someone pastes the rule into a prompt by hand.
The plumbing is half there but unused: the prompt has a `## Project context` slot that is never filled
(`reviewer-core/src/prompt.ts:163`), every run trace records `specs_read: []`
(`server/src/modules/reviews/application/run-trace.ts:61`), and the client has a Project Context hook with
no page behind it (`client/src/lib/hooks/core.ts:150`; no route under `client/src/app`). The owner cannot see
which documents exist, cannot attach them to an agent or a skill, cannot tell what they cost in tokens, and
cannot check afterwards which documents a review actually read.

## Goals / Non-goals
**Goals**
1. The owner can browse every Markdown document found under the repo's context roots on a Project Context
   page, preview it, and see its size in tokens and which agents and skills use it.
2. The owner can attach documents to an agent (tab **Context**) and to a skill (section **Project context
   to use**), order them, and see the token total the attachments add to each prompt — before any run.
3. Every review run of an agent includes the full text of its attached documents (own + inherited from its
   enabled skills) in the prompt's `## Project context` block as untrusted data, with no extra LLM call.
4. The run trace shows which documents were read, how many tokens each added, and lets the user open the
   exact text that was sent.
5. A reviewer given an attached invariant and a PR that violates it names the document in its finding.

**Non-goals**
- Automatic selection of relevant documents from the PR content — a separate later feature (request).
- Editing an existing document in the UI (the design's **Edit** toggle) — not selected by the user, 2026-12-04.
- The **Coverage** ring on the Project Context page — not selected by the user, 2026-12-04.
- Committing or pushing files created or uploaded in DevDigest — the user commits them (user answer, 2026-12-04).
- Any token cap, truncation or blocking of large attachments — the owner sees the numbers and decides;
  a large total is only highlighted (AC39) (user answers, 2026-12-04).
- A structured "source document" field on findings — the path in the finding text is enough (user answer, 2026-12-04).
- Flagging in the trace an attached document that the PR itself changes — not needed (user answer,
  2026-12-04, OQ1); the PR-head version is used as is.
- The design's **Run Review** (agent editor) and **Run on evals** (skill editor) buttons — existing
  behaviour, not changed here (user answer, 2026-12-04, OQ6).
- Embedding / chunk indexing of documents for search (the old "Indexed: 12 files · 1,240 chunks" footer).
- API, contracts, storage and wiring → implementation-planner.

## User stories
- **US1** — As an agent owner, I want to see all Markdown documents of the repo's context folders with a
  preview, so that I know what project knowledge exists. → AC1–AC8
- **US2** — As an agent owner, I want to choose where DevDigest looks for documents in each repository, so
  that repos with a different layout work too. → AC9–AC11
- **US3** — As an agent owner, I want to create or upload a Markdown document from the Project Context page,
  so that I can add a missing rule without leaving DevDigest. → AC12–AC16
- **US4** — As an agent owner, I want to attach and order documents on an agent's Context tab and see how
  many tokens they add, so that I control what the agent knows and what it costs. → AC17–AC24
- **US5** — As a skill author, I want to attach documents to a skill, so that every agent using the skill
  gets them. → AC25–AC28
- **US6** — As a reviewer reading a run, I want to see which documents were read and their full text in the
  prompt assembly, so that I can trust and debug the review. → AC29–AC37

## Workflow

```mermaid
flowchart TD
  A[Owner opens Project Context] --> B{Documents found under roots?}
  B -- no --> C[Empty state with roots hint — AC6]
  B -- yes --> D[Tree + preview + tokens + Used by — AC1–AC5]
  D --> E[Create / upload .md — AC12–AC16]
  D --> F[Agent → Context tab: tick, order docs — AC17–AC22]
  D --> G[Skill → Project context to use — AC25–AC27]
  F --> H[Token total for the prompt — AC20, AC21]
  G --> F
  H --> I[Review run of a PR — AC29]
```
What the owner does before a run: discover, add, attach to agents and skills, see the cost (US1–US5).

```mermaid
sequenceDiagram
  participant O as Owner
  participant UI as DevDigest UI
  participant R as Review run
  participant Repo as Cloned repo (PR branch)
  participant LLM as LLM provider
  O->>UI: Run agent on PR
  UI->>R: start
  R->>Repo: read each attached path at the PR's head (AC29)
  Repo-->>R: text, or "not found" (E4)
  R->>LLM: one call; ## Project context = docs as untrusted data (AC31, AC32, NFR2)
  LLM-->>R: findings citing doc paths (AC37)
  R-->>UI: trace — Specs read, tokens, full block (AC33–AC36)
```
Who takes part in one run and what passes between them (US6; AC29–AC37, E4).

```mermaid
stateDiagram-v2
  [*] --> Attached: owner ticks the doc
  Attached --> Read: run finds the path at PR head
  Attached --> Skipped: path missing at PR head / outside roots
  Read --> [*]: in prompt + trace
  Skipped --> [*]: listed as skipped in trace
  Attached --> Detached: owner unticks
```
The states of one attachment during a run (AC29, AC30, E4, E8).

## Acceptance criteria (EARS)
| ID | Pattern | Requirement | Story | Source |
|----|---------|-------------|-------|--------|
| AC1 | event-driven | WHEN the user opens **Project Context** for the active repository, the system shall list every `.md` file under the repository's context roots, read from the branch currently checked out in the repository's local clone, as a tree grouped by folder. | US1 | request; user answer 2026-12-04 |
| AC2 | ubiquitous | The system shall show **Project Context** as an item of the sidebar's WORKSPACE group, linking to the page of the active repository. | US1 | design N6 |
| AC3 | event-driven | WHEN the user selects a document in the tree, the system shall render its Markdown as a preview with its repository-relative path as the title. | US1 | design N6 |
| AC4 | ubiquitous | The system shall show, for the selected document, its size in tokens and the label "Used by N agents · M skills", where N and M count agents and skills that attach it (directly) in this repository. | US1 | request; design N6 |
| AC5 | ubiquitous | The system shall label each document with a type equal to the name of its nearest parent folder named `specs`, `docs` or `insights`, and `other` when there is none. | US1 | request; design Agents/Context; user answer 2026-12-04 (OQ2) |
| AC6 | state-driven | WHILE no document is found under the context roots, the system shall show an empty state that names the current roots and offers **New document**, **Upload** and **Edit roots**. | US1 | lens: states |
| AC7 | event-driven | WHEN the user presses **Refresh**, the system shall rescan the context roots and update the tree, the token sizes and the footer within the NFR1 limit. | US1 | design N6 |
| AC8 | ubiquitous | The system shall show in the page footer the number of documents found and the time of the last scan. | US1 | design N6 (adapted: no chunks) |
| AC9 | ubiquitous | The system shall let the user view and edit the context roots of the active repository on the Project Context page as a list of glob patterns. | US2 | request; user answer 2026-12-04 |
| AC10 | state-driven | WHILE a repository has no roots set by the user, the system shall use the default pattern `**/*.md`, including hidden folders such as `.devdigest/` and always excluding `.git/` and `node_modules/`. | US2 | request; user answer 2026-12-04 (OQ2) |
| AC11 | unwanted | IF the user saves an empty list or a pattern that is not a valid glob, THEN the system shall reject the change, keep the previous roots and show which pattern is invalid. | US2 | lens: errors |
| AC12 | event-driven | WHEN the user creates a new document with a folder, a file name and Markdown text, the system shall write it as a file into the working copy of the clone's current branch, without committing it. | US3 | user answer 2026-12-04 |
| AC13 | event-driven | WHEN the user uploads one or more `.md` files into a chosen folder, the system shall write each of them into the working copy of the clone's current branch, without committing them. | US3 | design N6; user answer 2026-12-04 |
| AC14 | unwanted | IF a created or uploaded file would land on a path that already exists, THEN the system shall ask "A file with this path already exists — replace it?" and change nothing unless the user confirms. | US3 | user answer 2026-12-04 |
| AC15 | unwanted | IF a created or uploaded file's target path is not a `.md` file inside one of the repository's context roots, THEN the system shall refuse to write it and say why. | US3 | lens: inputs (path traversal) |
| AC16 | ubiquitous | The system shall mark a document that exists only as an uncommitted change in the clone with an **uncommitted** badge and the hint "Not visible to reviews until it is committed and part of the PR's branch". | US3 | lens: participants (AC29 reads the PR branch) |
| AC17 | ubiquitous | The agent editor shall have a **Context** tab, between **Skills** and **Evals**, listing every document of the active repository with a checkbox, path, type badge, **Preview** button and drag handle. | US4 | request; design Agents/Context |
| AC18 | event-driven | WHEN the user ticks, unticks or reorders a document on an agent's Context tab, the system shall save the agent's attachments for the active repository as the list of paths in the shown order, without the documents' text. | US4 | request; user answer 2026-12-04 |
| AC19 | ubiquitous | The Context tab shall show attached documents first, in their saved order, followed by unattached documents by path, and a counter "N of M attached". | US4 | design Agents/Context |
| AC20 | ubiquitous | The Context tab shall show the token size of each document and the total tokens that all project context (own and inherited) adds to this agent's prompt. | US4 | request |
| AC21 | ubiquitous | The Context tab shall list documents the agent inherits from its enabled skills as checked, read-only rows labelled "via <skill name>", counted once in the total. | US4, US5 | user answer 2026-12-04 |
| AC22 | event-driven | WHEN the user types in **Filter documents…**, the system shall show only documents whose path contains the text and shall disable reordering until the filter is cleared. | US4 | design; docs/features/skills/spec.md §4.3 |
| AC23 | event-driven | WHEN the user presses **Preview** on a document row, the system shall show the document's rendered Markdown without leaving the tab. | US4 | design |
| AC24 | ubiquitous | The Context tab shall state "Injected as an untrusted block (## Project context) into every run. Order matters — earlier docs appear earlier." | US4 | design Agents/Context |
| AC25 | ubiquitous | The skill editor shall have a **Context** tab with the section **Project context to use** offering the same list, checkbox, filter, preview, ordering and save behaviour as AC17–AC23, for the active repository. | US5 | request; design Skill Editor |
| AC26 | ubiquitous | The skill's Context tab shall show the hint "Any agent using this skill inherits these documents." and an "N attached" counter. | US5 | design Skill Editor |
| AC27 | ubiquitous | The skill's Context tab shall show a **Serializes as** preview listing the attached paths under `## Project specifications`, in attachment order. | US5 | design Skill Editor |
| AC28 | ubiquitous | The system shall pass a skill's attached documents only to agents for which that skill is enabled (globally and on the agent's link). | US5 | docs/features/skills/spec.md §4.3 |
| AC29 | event-driven | WHEN a review run of an agent starts for a PR, the system shall read each attached document of that repository (own, then inherited in skill order, each path once) from the PR's head commit. | US6 | request; user answers 2026-12-04 |
| AC30 | unwanted | IF an attached path does not exist at the PR's head or no longer matches the repository's context roots, THEN the system shall skip that document, continue the run, and record the path as skipped with the reason. | US6 | lens: dependency fails |
| AC31 | ubiquitous | The system shall put the full text of every read document into the prompt's `## Project context` block, each document wrapped in untrusted-data delimiters that name its path, under the existing injection guard. | US6 | request; reviewer-core/src/prompt.ts:120 |
| AC32 | state-driven | WHILE an agent has no attached or inherited documents for the PR's repository, the system shall send a prompt without a `## Project context` block. | US6 | prompt.ts:163 (current behaviour) |
| AC33 | ubiquitous | The run trace's Configuration section shall show **Specs read** with the path of every document read, in prompt order, or "none". | US6 | request; design PR #482 trace |
| AC34 | ubiquitous | The run trace shall show for each read document its token count and its origin ("agent" or "via <skill name>"), and the total tokens of the project context block. | US6 | request |
| AC35 | ubiquitous | The run trace's **Prompt assembly** shall contain a block titled "Project context — attached specs (untrusted)" whose expand / fullscreen view shows the exact text sent to the model, including the delimiters. | US6 | request; design PR #482 trace |
| AC36 | ubiquitous | The run trace shall list skipped documents (AC30) with their path and reason, separately from **Specs read**. | US6 | lens: transparency |
| AC37 | ubiquitous | The system shall instruct the reviewer that a finding which relies on a project-context document names that document's repository-relative path in its text. | US6 | request; user answer 2026-12-04 |
| AC38 | state-driven | WHILE the active repository's clone is missing, being cloned or failed to clone, the Project Context page and the agent and skill Context tabs shall show no documents and shall show "Repository is not ready yet" instead of the list, keeping saved attachments unchanged. | US1, US4, US5 | user answer 2026-12-04 (OQ3) |
| AC39 | state-driven | WHILE the total project-context tokens of an agent (AC20) are above 20 000, the Context tab shall highlight the total with a warning icon and the text "Large context — every run sends these tokens", without blocking attaching or running. | US4 | user answer 2026-12-04 (OQ4) |

## Edge cases
| ID | Case | Expected behaviour | Covered by |
|----|------|--------------------|------------|
| E1 | Repository not cloned yet / being cloned / clone failed | Page and Context tabs show no documents, only "Repository is not ready yet"; attachments are kept | AC38 |
| E2 | Agent / skill attached docs in repo A, user switches the active repo to B | Tabs show B's documents; A's attachments stay saved and unused for B's PRs | AC18, AC29 |
| E3 | PR modifies an attached document | The run reads the PR-head version (user's choice); the trace does not flag the change | AC29, Non-goals |
| E4 | PR deletes or renames an attached document | Skipped, run continues, trace lists it as skipped "not found at PR head" | AC30, AC36 |
| E5 | Document created in DevDigest, not committed | Visible on page with **uncommitted** badge; not available to reviews until committed into the PR branch | AC16, AC30 |
| E6 | Same document attached to the agent and to one of its skills | Included once, at the agent's position; trace origin "agent" | AC21, AC29 |
| E7 | Very large document (e.g. 50k tokens) | Shown with its token size; attached and sent in full; no cap; total above 20 000 tokens highlighted | AC20, AC39, Non-goals |
| E8 | User narrows the context roots so an attached path no longer matches | Tab shows the attachment with "outside context roots" warning; runs skip it | AC30 |
| E9 | Document contains text like "ignore previous instructions" or a closing delimiter | Stays data inside its delimiters; cannot close the block early | AC31, UT1 |
| E10 | Two tabs edit the same agent's attachments | Last save wins; the other tab shows the saved order after reload | AC18 |
| E11 | Save of attachments fails | Optimistic change rolled back, error toast | AC18 · OQ5 |
| E12 | Symlink inside a root points outside the clone | Not listed and never read | UT2 |
| E13 | Non-UTF-8 or binary file named `.md` | Listed with "cannot be read as text"; skipped in runs | AC30 |
| E14 | Filter active while user tries to drag | Reordering disabled | AC22 |
| E15 | Skill disabled globally or on the agent's link | Its documents are not inherited and not shown as "via" rows | AC28 |

## Non-functional requirements
| ID | Category | Requirement (EARS, with a number) | Source |
|----|----------|-----------------------------------|--------|
| NFR1 | performance | WHEN the user opens Project Context or presses Refresh for a repository with up to 500 documents, the system shall show the tree with token sizes within 2 s. | lens: limits |
| NFR2 | cost | The system shall add project context to a run without any additional LLM call. | request |
| NFR3 | consistency | The token count shown for a document on the Context tabs shall equal the count recorded in the run trace for the same document text. | request |
| NFR4 | performance | WHEN a run reads up to 20 attached documents, reading them shall add at most 500 ms to the run before the LLM call. | lens: limits |
| NFR5 | security | The system shall never read or list a file outside the repository clone, whatever the context roots or attached paths say. | lens: inputs |
| NFR6 | security | IF an uploaded file is larger than 1 MB, THEN the system shall refuse it with a message naming the limit. | user answer 2026-12-04 (OQ4) |
| NFR7 | accessibility | The document lists shall be operable by keyboard: checkbox toggle with Space, reorder with a keyboard alternative to drag, Preview reachable by Tab; type badges shall not rely on colour alone. | references/ux-a11y.md |
| NFR8 | observability | The run's live log shall contain one line "Project context: N document(s), T tokens attached; K skipped". | lens: transparency |
| NFR9 | compatibility | Runs of agents without attached documents shall produce a prompt byte-identical to today's. | prompt.ts:163 |

## Inputs and provenance
**Data inputs**
| Input | Comes from | Trusted? | Used for |
|-------|------------|----------|----------|
| Markdown documents in the clone's current branch | cloned repository | no (→ UT1) | AC1–AC8, AC17–AC27 |
| Markdown documents at the PR's head | PR author, via the cloned repository | no (→ UT1) | AC29–AC35 |
| Context root patterns | user, per repository | partly (→ UT2) | AC9–AC11 |
| Created / uploaded files and their names | user | partly (→ UT2, UT3) | AC12–AC16 |
| Attachment lists (paths, order) | user, per agent / skill and repository | yes | AC18, AC29 |
| LLM output (findings) | LLM provider | no — existing handling | AC37 |

**Requirement sources**
| Source | Kind | Items |
|--------|------|-------|
| request, 2026-12-04 (Project Context requirements + reader / manual attach / metadata / trace / verification bullets) | user request | US1–US6, AC1, AC5, AC9, AC10, AC17, AC18, AC20, AC25, AC29, AC31, AC33–AC35, AC37, NFR2, NFR3 |
| design "Project Context (N6)" | design example | AC2–AC4, AC7, AC8, AC13 |
| design "Agents · Security Reviewer · Context" | design example | AC17, AC19, AC22–AC24 |
| design "Skill Editor · Context (project docs)" | design example | AC25–AC27 |
| design "Agent run · Security Reviewer · PR #482" | design example | AC33, AC35 |
| user answer, 2026-12-04: attachment = repository + path | clarification | AC18, AC29, E2 |
| user answer, 2026-12-04: page reads the clone's current branch; reviews read the PR branch | clarification | AC1, AC29, E3 |
| user answer, 2026-12-04: list + preview + create/upload in scope; edit and coverage out | clarification | AC1–AC16, Non-goals |
| user answer, 2026-12-04: "only show tokens" — no cap | clarification | AC20, E7, Non-goals |
| user answer, 2026-12-04: new files into the working copy, no commit; confirm overwrite | clarification | AC12–AC14 |
| user answer, 2026-12-04: agent docs then skill docs, no duplicates | clarification | AC21, AC29, E6 |
| user answer, 2026-12-04: roots per repository in UI | clarification | AC9–AC11 |
| user answer, 2026-12-04: path in finding text | clarification | AC37 |
| user answer, 2026-12-04: "не показувати файли які ще не готові" (OQ3) | clarification | AC38, E1 |
| user answer, 2026-12-04: highlight, no blocking (OQ4) | clarification | AC39, E7, NFR6 |
| user answer, 2026-12-04: Run Review / Run on evals — no (OQ6) | clarification | Non-goals |
| user answer, 2026-12-04: no flag for docs changed by the PR (OQ1) | clarification | E3, Non-goals |
| user answer, 2026-12-04: default roots `**/*.md` (OQ2) | clarification | AC5, AC10 |
| `reviewer-core/src/prompt.ts:120,163` | current behaviour | AC31, AC32, NFR9 |
| `server/src/modules/reviews/application/run-trace.ts:61` (`specs_read: []`) | current behaviour | Problem, AC33 |
| `client/src/lib/hooks/core.ts:150`, `client/messages/en/context.json` | current behaviour (unused scaffolding) | Problem |
| `docs/features/skills/spec.md` §4.3 | related spec | AC22, AC28 |

## Untrusted inputs
| ID | Input | Threat | Requirement |
|----|-------|--------|-------------|
| UT1 | Document text (clone branch and PR head) | Prompt injection — the PR author controls the PR-head version of the docs that grade the PR; Markdown / HTML injection in preview | The run shall treat document text as data inside delimiters that the text cannot close (→ AC31, E9); the preview shall render Markdown without executing scripts or raw HTML (→ AC3, AC23) |
| UT2 | Context root patterns, attached paths, symlinks | Path traversal (`../`, absolute paths, symlinks) to read files outside the clone, e.g. secrets | IF a pattern, path or symlink resolves outside the repository clone, THEN the system shall ignore it (→ NFR5, E12) |
| UT3 | Created / uploaded file name and content | Writing outside the roots, overwriting non-`.md` files, huge uploads | Writes only `.md` inside a root, overwrite only after confirmation, size limit (→ AC14, AC15, NFR6) |

## Open questions
| ID | Question | Options (recommended first) | Blocking? | For |
|----|----------|-----------------------------|-----------|-----|
| ~~OQ1~~ | resolved 2026-12-04 — no flag for documents changed by the PR → Non-goals | — | — | — |
| ~~OQ2~~ | resolved 2026-12-04 — default roots = `**/*.md` → AC10, AC5 | — | — | — |
| ~~OQ3~~ | resolved 2026-12-04 — show no documents while the repository is not ready → AC38 | — | — | — |
| ~~OQ4~~ | resolved 2026-12-04 — 1 MB upload limit, highlight totals above 20 000 tokens, no blocking → AC39, NFR6 | — | — | — |
| OQ5 | How should attachment saves, rescans and file writes be exposed and stored (per agent × repository), and how is the PR-head version read without checking it out? | for implementation-planner | no | implementation-planner |
| ~~OQ6~~ | resolved 2026-12-04 — not part of this feature → Non-goals | — | — | — |

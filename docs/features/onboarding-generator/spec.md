# Spec: Onboarding Generator

Spec ID: onboarding-generator
Status: approved
Approved: 2026-12-04 (user)
Supersedes: —
Date: 2026-12-04 · Packages: client, server · Author: spec-creator (with user answers, 2026-12-04, collected by the main session: OQ1–OQ6, OQ8)

## Problem and user
A **developer new to a repository** imports it into DevDigest (to review its PRs or to start working on it)
and has to find their way around before they can do anything: what the parts are, which files matter, how
to start it locally, what to read first and what to do on day one. Today they read the README (when there is
one) and click around the file tree on their own. DevDigest already knows a lot about every indexed repo, but
none of it reaches this user. The repository index ranks files by importance and builds dependency chains
labelled "onboarding reading-path" (`server/src/modules/repo-intel/ranking.ts:106`), but nothing calls them.
Unused scaffolding exists too: a stored tour per repo, an "Onboarding Tour" model choice in Settings → Feature
Models, a draft generation prompt, and UI strings with the "Onboarding Tour" label (`client/messages/en/onboarding.json`,
`client/messages/en/shell.json`). There is no page and no sidebar item (`client/src/vendor/ui/nav.ts` WORKSPACE
group: Pull Requests, Project Context). The roadmap lists "Onboarding generator" under M5 (`README.md`).

## Goals / Non-goals
**Goals**
1. The developer can open an **Onboarding Tour** for the active repository from the sidebar and find it already
   generated after the repository's first index, or generate it with one action. The tour has five sections:
   Architecture overview, Critical paths, How to run locally, Guided reading path, First tasks.
2. Every file path and every command in the tour exists in the repository: 0 invented paths or commands are
   shown (AC17, AC18).
3. A saved tour opens again without a new LLM call, and the page says when the repository has changed since
   the tour was generated.
4. A failed or partial generation never destroys the previously saved tour and always tells the developer what
   happened, including when nobody was watching an automatic generation.

**Non-goals**
- Generating the tour automatically after later syncs or re-indexes. It runs automatically only once, after
  the first index of a newly added repository. After that, the changed-since banner and **Regenerate** take
  over (user answer, 2026-12-04, OQ3).
- Retrying a skipped or failed automatic generation automatically, for example when an API key is added or
  source files appear later. The developer presses **Generate onboarding tour** (follows from OQ3).
- Automatic generation for repositories added before this feature ships. They show the empty state (AC2).
- A **Share link** button, or any other way to share or export the tour. The design's button is dropped
  (user answer, 2026-12-04, OQ2).
- Repository-specific or model-written first tasks, and tasks taken from GitHub issues. First tasks is a fixed
  checklist (user answer, 2026-12-04, OQ1).
- Marking first-task items as done, or tracking progress through the tour.
- Keeping a history of tours, comparing versions, or editing the tour text by hand.
- Regenerating a single section on its own.
- An in-app file viewer. **Open** goes to GitHub (user answer, 2026-12-04, OQ4).
- A second diagram, such as a request flow under Critical paths (user answer, 2026-12-04, OQ6).
- Choosing the tour language. The tour is written in English, like the rest of the UI.
- An MCP tool that returns the tour.
- The earlier draft section set in the unused scaffolding (overview, architecture, key modules, getting
  started, conventions & gotchas, routes and APIs). This spec's five sections replace it.
- API, contracts, storage, the input sent to the model, and how this feature reuses the existing scaffolding
  → implementation-planner.

## User stories
- **US1:** As a developer new to a repository, I want an Onboarding Tour of the active repository in the sidebar
  that is ready after the repository is first indexed, or that I can generate with one action, so that I get
  oriented without reading the whole codebase. → AC1–AC7, AC22, AC23, AC26–AC28
- **US2:** As a developer new to a repository, I want an architecture overview with a component diagram, so that
  I understand the main parts and how they connect. → AC8
- **US3:** As a developer new to a repository, I want the critical files and a guided reading order, each with a
  reason and a way to open the file, so that I read the code that matters first. → AC10, AC11, AC15
- **US4:** As a developer new to a repository, I want copyable commands to run the project locally, taken from
  the repository itself, so that I can start it without guessing. → AC12, AC13, AC19
- **US5:** As a developer new to a repository, I want a short standard checklist of first steps, so that I know
  what to do on day one. → AC16
- **US6:** As a developer, I want to trust the tour: no invented files or commands, a clear sign when it is out
  of date, and clear messages when generation fails, so that I don't follow wrong directions. → AC17–AC21, AC24
- ~~**US7**~~ removed (2026-12-04, Share link dropped by the user, OQ2)

## Workflow

```mermaid
flowchart TD
  N[New repository: first index completes] --> Q{"Source files and API key? (AC26)"}
  Q -- yes --> J
  Q -- no --> A
  A[Developer opens Onboarding Tour] --> B{"Ready, with source files and API key?"}
  B -- no --> C["Not ready, nothing to tour or no API key (AC22, AC23, AC27)"]
  B -- yes --> E{Saved tour exists?}
  E -- no --> F["Empty state + Generate onboarding tour (AC2)"]
  E -- yes --> G["Tour: header, contents, 5 cards (AC5–AC16)"]
  G --> I["Changed-since banner if the repo moved on (AC24)"]
  F --> J["Generating… in every open tab (AC4)"]
  G -- Regenerate --> J
  J -- success --> G
  J -- "1 to 3 sections failed" --> K["Tour with failed cards marked (AC20)"]
  J -- failure --> L["Error on this and later visits; earlier tour kept (AC21)"]
```
How a tour comes into being, automatically or by hand, and what the developer sees when opening the page
(US1, US6; AC2, AC4, AC20–AC24, AC26, AC27). The outcome reaches an open page without a reload (AC28).

```mermaid
stateDiagram-v2
  [*] --> NoTour
  NoTour --> Generating: first index of a new repo (AC26)
  NoTour --> Generating: Generate onboarding tour (AC3)
  Generating --> Ready: success (AC3)
  Generating --> Failed: failure, no earlier tour (AC21)
  Generating --> Ready: failure, earlier tour kept (AC21)
  Failed --> Generating: Try again (AC21)
  Ready --> Stale: repository indexed at a newer commit (AC24)
  Ready --> Generating: Regenerate (AC3, AC4)
  Stale --> Generating: Regenerate (AC24)
```
The states of one repository's tour (AC3, AC4, AC21, AC24, AC26; E6, E9, E10, E18).

```mermaid
sequenceDiagram
  participant D as Developer
  participant UI as DevDigest UI
  participant G as Tour generation
  participant I as Repository index
  participant R as Cloned repository
  participant L as LLM provider
  alt first index of a newly added repository (AC26)
    I->>G: start for that repository
  else Generate or Regenerate
    D->>UI: Generate onboarding tour
    UI->>G: start for the active repository
  end
  G->>I: file count, ranked files, dependency chains
  G->>R: README, manifests and run scripts at the indexed commit (untrusted, UT1)
  G->>L: one request with the facts as data (NFR2)
  L-->>G: four written sections (untrusted, UT2)
  G->>G: drop paths and commands not found in the repository (AC17, AC18)
  G-->>UI: saved tour with the fixed First tasks, or an error with the earlier tour kept (AC16, AC21, AC28)
  D->>UI: Open on a file
  UI-->>D: the file on GitHub at the tour's commit, in a new tab (AC11)
```
Who takes part in one generation and what passes between them, in business terms (US1, US6; AC3, AC11, AC16,
AC17, AC18, AC21, AC26, AC28).

## Acceptance criteria (EARS)
"The tour's commit" means the commit of the repository's local clone that the index described when the tour
was generated. "The four written sections" are Architecture overview, Critical paths, How to run locally and
Guided reading path. First tasks is fixed text (AC16).

| ID | Pattern | Requirement | Story | Source |
|----|---------|-------------|-------|--------|
| AC1 | ubiquitous | The sidebar shall show **Onboarding Tour** in the WORKSPACE group between **Pull Requests** and **Project Context**, linking to the tour page of the active repository, and shall mark it active only while that page is open. | US1 | design 1.webp; `client/src/components/app-shell/helpers.ts:29` (the Add repository page matches the same path word today) |
| AC2 | state-driven | WHILE the active repository has no saved tour and no generation is running, the page shall show the title "Generate onboarding tour", one sentence naming the five sections and a **Generate onboarding tour** button. | US1 | lens: states; `client/messages/en/onboarding.json` (existing labels) |
| AC3 | event-driven | WHEN the developer presses **Generate onboarding tour** or **Regenerate**, the system shall generate a tour of the active repository with exactly these five sections in this order (Architecture overview, Critical paths, How to run locally, Guided reading path, First tasks) and, on success, replace the repository's saved tour with it. | US1 | request; design 1.webp |
| AC4 | state-driven | WHILE a generation for a repository is in progress, automatic or manual, every open tour page of that repository shall show **Regenerating…** (or **Generating…** when there is no saved tour) on a disabled button and shall keep showing the saved tour, if there is one. | US1 | lens: concurrency; user answer 2026-12-04 (OQ3: page opened during the automatic generation); `onboarding.json` (existing labels) |
| AC5 | ubiquitous | The tour page shall show the breadcrumb "<owner/name> › Onboarding Tour", the title "Onboarding for <repository name>" and the subtitle "Generated from index of N files · last refreshed <relative time>", where N is the number of files in the repository index at generation time, followed by " · partial index" when that index was partial. | US1 | design 1.webp; lens: huge repos |
| AC6 | ubiquitous | The tour page shall show an **On this page** list of the five section titles that scrolls to a section when one is selected and highlights the section currently in view. | US1 | design 1.webp |
| AC7 | ubiquitous | Each section shall be a card, expanded when the page opens, that collapses or expands when the developer activates its header. | US1 | design 1.webp, 2.webp |
| AC8 | ubiquitous | The **Architecture overview** card shall show 1 to 3 paragraphs that name the repository's main components with their repository paths in code style, followed by one box-and-arrow diagram of 3 to 12 components and the connections between them, or by the text "Diagram not available for this tour." when the diagram cannot be drawn. | US2 | request; design 1.webp; user answer 2026-12-04 (OQ6: one diagram); `server/src/prompts/onboarding.system.md` ("invalid diagrams are dropped") |
| ~~AC9~~ | — | removed (2026-12-04, merged into AC8 to keep the AC count within 25 after the OQ3 additions) | — | — |
| AC10 | ubiquitous | The **Critical paths** card shall list 3 to 8 files, each row with its repository path, a one-line reason and an **Open** button. | US3 | request; design 1.webp |
| AC11 | event-driven | WHEN the developer presses **Open** on a file in any section, the system shall open that file on GitHub at the tour's commit in a new browser tab. | US3 | design 1.webp; user answer 2026-12-04 (OQ4); docs/features/conventions-extractor/spec.md §3 "Evidence link" (same behaviour) |
| AC12 | ubiquitous | The **How to run locally** card shall list 1 to 10 numbered commands, each in its own row with a copy button and the name of the repository file it was taken from, under the hint "Commands are copied from the repository. Check them before you run them." | US4 | request; design 1.webp, 2.webp; UT3 |
| AC13 | event-driven | WHEN the developer presses a command's copy button, the system shall put the exact command text on the clipboard, without its number, and show "Copied" on that button for 2 s. | US4 | design 2.webp |
| ~~AC14~~ | — | removed (2026-12-04, merged into AC19, which now carries the "No run instructions found in this repository." message) | — | — |
| AC15 | ubiquitous | The **Guided reading path** card shall list 3 to 10 files in the recommended reading order, each numbered, with its repository path, one "why read it" line and an **Open** button. | US3 | request; design 2.webp |
| AC16 | ubiquitous | The **First tasks** card shall show the same fixed checklist for every repository, not written by the model, with exactly these items in this order: "Run the project locally using the steps in How to run locally.", "Run the project's tests and check that they pass.", "Read the first three files of the Guided reading path.", "Make a small change on a new branch and open a pull request." | US5 | request; user answer 2026-12-04 (OQ1: fixed checklist, the same for every repo) |
| AC17 | ubiquitous | The system shall show a repository path in the tour (in text, in a list row or in a diagram box) as a path only if it names a file or folder, or is a pattern matching at least one file, in the repository at the tour's commit; any other path is removed from lists and shown as plain text in paragraphs. | US6 | request (grounding); `onboarding.system.md` grounding rules |
| AC18 | ubiquitous | The system shall show a command in **How to run locally** only if the command text appears in the repository file named as its source at the tour's commit. | US6 | request (grounding); lens: inputs |
| AC19 | unwanted | IF the Critical paths, How to run locally or Guided reading path card has no items left after AC17 and AC18, THEN that card shall show "No run instructions found in this repository." for How to run locally and "Not enough information in this repository for this section." for the other two. | US4, US6 | lens: states (repos without a README, docs-only repos) |
| AC20 | unwanted | IF at least one but not all of the four written sections are usable, THEN the system shall save and show the usable sections and the fixed First tasks, and show "This section could not be generated. Try Regenerate." in each of the other cards. | US6 | lens: dependency fails; user answer 2026-12-04 (OQ5) |
| AC21 | unwanted | IF a generation, automatic or manual, fails as a whole (model error, timeout, server restart, or none of the four written sections usable), THEN the tour page shall keep the saved tour unchanged and show "Couldn't generate the onboarding tour: <reason>" with a **Try again** button, on every visit until a generation succeeds. | US6 | lens: dependency fails; user answer 2026-12-04 (OQ3: automatic run fails); `onboarding.json` "loadError" (existing) |
| AC22 | state-driven | WHILE the active repository is not cloned, is being cloned or indexed, or its clone or index failed, the tour page shall show "Repository is not ready yet" instead of the tour and shall disable **Generate onboarding tour** and **Regenerate**. | US1 | docs/features/project-context/spec.md AC38 (same wording) |
| AC23 | unwanted | IF the repository index holds no source files, THEN the tour page shall disable **Generate onboarding tour** and show "Nothing to tour: no source files were indexed in this repository." | US1 | lens: states (empty and non-code repos); user answer 2026-12-04 (OQ3: not eligible at first index) |
| AC24 | state-driven | WHILE the repository's latest indexed commit differs from the tour's commit, the tour page shall show the banner "This repository has changed since the tour was generated." with a **Regenerate** button. | US6 | user answer 2026-12-04 (OQ3: keep the banner) |
| ~~AC25~~ | — | removed (2026-12-04, Share link dropped by the user, OQ2) | — | — |
| AC26 | event-driven | WHEN the first index of a newly added repository completes with at least one source file indexed and an API key configured for the provider of the **Onboarding Tour** model, the system shall start one tour generation for that repository without any action by the developer. | US1 | user answer 2026-12-04 (OQ3: automatically once after the first index) |
| AC27 | state-driven | WHILE no API key is configured for the provider of the **Onboarding Tour** model, the tour page shall disable **Generate onboarding tour** and **Regenerate** and show "Add an API key for <provider> in Settings to generate the tour." with a link to Settings → API Keys. | US1 | user answer 2026-12-04 (OQ3: no LLM provider or key configured) |
| AC28 | event-driven | WHEN a generation of a repository ends while that repository's tour page is open, the page shall show the outcome (the new tour, the partial tour or the error) without a reload. | US1 | user answer 2026-12-04 (OQ3: page opened during the automatic generation) |

## Edge cases
| ID | Case | Expected behaviour | Covered by |
|----|------|--------------------|------------|
| E1 | First visit, no tour saved, nothing running (for example a repository added before this feature) | Empty state with **Generate onboarding tour** | AC2 |
| E2 | Repository not cloned or indexed yet, being indexed, or index failed | "Repository is not ready yet", generation disabled | AC22 |
| E3 | Empty repository or a repository with no source files (docs only) | No automatic generation; generation disabled with "Nothing to tour…" | AC23, AC26 |
| E4 | Repository with code but no README and no run scripts | Tour is generated; How to run locally shows "No run instructions found in this repository." | AC19 |
| E5 | Huge repository (for example 12 000+ files) or an index marked partial | Tour is generated from the index; subtitle says " · partial index"; time and cost limits hold | AC5, NFR1, NFR3 |
| E6 | Model error, timeout, or output that cannot be used | Saved tour kept; error message with **Try again** | AC21, NFR1 |
| E7 | Model returns two good written sections and two broken ones | Good ones and First tasks saved and shown; broken cards say "could not be generated" | AC20 |
| E8 | Model cites a file that does not exist or a command not in the repository | Path or command not shown as such; card falls back to its "no items" message if nothing is left | AC17, AC18, AC19 |
| E9 | **Regenerate** pressed twice, in two tabs at once, or while the automatic generation runs | One generation per repository; buttons disabled in every tab while it runs | AC4 |
| E10 | Repository is synced and re-indexed after the tour was generated | No automatic generation; banner "This repository has changed since…" with **Regenerate** | AC24, AC26 |
| E11 | A file listed in the tour is deleted or renamed later | **Open** still works: it points at the tour's commit | AC11 |
| E12 | The architecture diagram is invalid or cannot be drawn | Paragraphs shown, "Diagram not available for this tour." | AC8 |
| E13 | Server restarts during a generation | Generation counts as failed; saved tour kept; developer can generate again | AC21 · OQ7 |
| E14 | The developer is on the Add repository page | **Onboarding Tour** is not marked active in the sidebar | AC1 |
| E15 | README contains "ignore previous instructions" or asks the model to cite a fake file | Treated as data; tour still has five sections; fake paths dropped | UT1, AC17 |
| E16 | README run steps contain a harmful command (for example piping a download into a shell) | Shown verbatim with its source file and the "Check them before you run them" hint; DevDigest never runs it | AC12, UT3 |
| E17 | The active repository is switched while a generation runs | The new repository's page shows its own state; the running generation finishes for its own repository | AC4, AC22, AC28 |
| E18 | The automatic generation fails while nobody has the page open | On the next visit: error "Couldn't generate the onboarding tour: <reason>" with **Try again** | AC21 |
| E19 | Developer opens the page while the automatic generation is still running | **Generating…** disabled; the tour appears when it ends, without a reload | AC4, AC28 |
| E20 | No API key for the Onboarding Tour model's provider at the first index | No automatic generation; page shows "Add an API key for <provider> in Settings…"; after a key is added the developer presses **Generate onboarding tour** (no automatic retry) | AC26, AC27, Non-goals |
| E21 | Repository removed from DevDigest and added again | Counts as a newly added repository: one automatic generation after its first index | AC26 |
| E22 | A docs-only repository later gets source files after a sync | No automatic generation; **Generate onboarding tour** becomes available | AC23, AC26, Non-goals |

## Non-functional requirements
| ID | Category | Requirement (EARS, with a number) | Source |
|----|----------|-----------------------------------|--------|
| NFR1 | performance | IF a generation has not finished within 120 s, THEN the system shall stop it and treat it as failed (AC21). | user answer 2026-12-04 (OQ8); docs/features/conventions-extractor/spec.md §3 (same limit) |
| NFR2 | cost | The system shall make at most one LLM request per generation, automatic or manual, and none when a saved tour is opened. | user answer 2026-12-04 (OQ8) |
| NFR3 | cost | The system shall send at most 60 000 input tokens to the model per generation, whatever the repository size. | user answer 2026-12-04 (OQ8) |
| NFR4 | performance | WHEN the developer opens the tour page of a repository with a saved tour, the system shall show the complete tour within 2 s. | lens: limits |
| NFR5 | compatibility | The system shall generate the tour with the provider and model chosen for **Onboarding Tour** in Settings → Feature Models. | existing Settings entry "Onboarding Tour" (`server/src/vendor/shared/contracts/platform.ts:45`) |
| NFR6 | security | The system shall never send to the model, store in the tour, or show the content of environment files, private keys, or any text matching the credential patterns used by pre-PR self-review. | root CLAUDE.md (secrets); lens: security |
| NFR7 | accessibility | The page shall be operable by keyboard alone: **On this page** links, card headers (with their expanded or collapsed state announced), **Open**, copy and **Regenerate** reachable by Tab and activated by Enter or Space, each with a visible focus indicator. | references/ux-a11y.md (WCAG 2.2 AA) |
| NFR8 | accessibility | The architecture diagram shall have a text alternative that lists its components and connections, and its colours shall not be the only way to tell components apart. | references/ux-a11y.md (WCAG 1.1.1, 1.4.1) |
| NFR9 | observability | WHEN a generation ends, the system shall log one line with the repository, whether it was automatic or manual, the outcome, the duration, the number of written sections generated and the number of paths and commands removed by AC17 and AC18. | lens: transparency |

## Inputs and provenance
**Data inputs**
| Input | Comes from | Trusted? | Used for |
|-------|------------|----------|----------|
| Repository index (file count, ranked files, dependency chains, partial flag, indexed commit, first-index completion) | DevDigest repository index, built from the clone | derived from untrusted files; the facts themselves are computed by DevDigest | AC5, AC8, AC10, AC15, AC24, AC26 |
| README, docs, manifests, run scripts and code excerpts | cloned repository | no (→ UT1) | AC8, AC12, AC18, AC19 |
| Generated tour text, lists, commands and diagram | LLM provider | no (→ UT2) | AC8–AC20 |
| Repository identity (owner, name) and clone state | DevDigest, from GitHub at import | yes | AC5, AC11, AC22 |
| Onboarding Tour model choice and whether its provider has an API key | Settings, chosen by the developer | yes | NFR5, AC26, AC27 |
| First tasks checklist | fixed product text | yes | AC16 |

**Requirement sources**
| Source | Kind | Items |
|--------|------|-------|
| request, 2026-12-04: "a tour of an unfamiliar repository in five parts: architecture overview, critical paths, how to run locally, recommended file reading order, and first tasks" | user request | US1–US5, AC3, AC8, AC10, AC12, AC15, AC16 |
| brief from the main session, 2026-12-04 (gaps: first tasks, trigger and staleness, share link, diagram scope, Open, grounding, huge or empty repos, failures, prompt injection) | request | US6, AC17–AC24 |
| user answer, 2026-12-04 (OQ1): option c, a fixed checklist, the same for every repo | clarification | AC16, US5, Non-goals |
| user answer, 2026-12-04 (OQ2): option c, drop Share link | clarification | ~~AC25~~, ~~US7~~, Non-goals |
| user answer, 2026-12-04 (OQ3): generate automatically once after the first index of a newly added repository, plus manual Regenerate; keep the banner; cover failed auto-run, ineligible repo, page opened during the run, no provider key | clarification | AC4, AC21, AC23, AC24, AC26–AC28, E18–E22, Non-goals |
| user answer, 2026-12-04 (OQ4): GitHub at the tour's commit, new tab | clarification | AC11 |
| user answer, 2026-12-04 (OQ5): show good sections, mark broken ones | clarification | AC20 |
| user answer, 2026-12-04 (OQ6): one component diagram only | clarification | AC8, Non-goals |
| user answer, 2026-12-04 (OQ8): 120 s, 60 000 input tokens, one LLM request per generation | clarification | NFR1–NFR3 |
| `/private/tmp/claude-501/-Users-bober-POC-dev-digest/8b258d06-c2a7-4076-9793-331a2a7cf7ec/images/1.webp` | design example | AC1, AC5–AC8, AC10, AC12 |
| `/private/tmp/claude-501/-Users-bober-POC-dev-digest/8b258d06-c2a7-4076-9793-331a2a7cf7ec/images/2.webp` | design example | AC12, AC13, AC15 |
| `client/src/vendor/ui/nav.ts:21-28` (WORKSPACE has no Onboarding Tour item) | current behaviour | Problem, AC1 |
| `client/src/components/app-shell/helpers.ts:29` (any path containing "onboarding", including the Add repository page, marks "onboarding-tour" active) | current behaviour | AC1, E14 |
| `client/messages/en/onboarding.json`, `client/messages/en/shell.json` | current behaviour (unused strings) | Problem, AC2, AC4, AC21 |
| `server/src/prompts/onboarding.system.md` (draft prompt: grounding rules, different section set) | current behaviour (unused) | AC8, AC17, Non-goals |
| `server/src/modules/repo-intel/ranking.ts:85-150` (top files by rank and dependency chains "onboarding reading-path", not called by any feature) | current behaviour | Problem, AC10, AC15 |
| `server/src/vendor/shared/contracts/platform.ts:45` (Onboarding Tour feature model) | current behaviour | NFR5, AC26, AC27 |
| docs/features/conventions-extractor/spec.md §3 | related spec | AC11, NFR1, NFR2 |
| docs/features/project-context/spec.md AC38 | related spec | AC22 |
| INSIGHTS.md 2026-12-04 (per-repo data on agents/skills) | lesson | E17 (tour is keyed by repository only) |
| `.claude/skills/spec-writing/references/ux-a11y.md` | guideline | NFR7, NFR8 |
| devdigest MCP `list_agents`, 2026-12-04 | live data: not available (API on 127.0.0.1:3001 not reachable) | none |
| Browser pane, 2026-12-04 | live UI: not available (no open tab; UI not running) | none |

## Untrusted inputs
| ID | Input | Threat | Requirement |
|----|-------|--------|-------------|
| UT1 | Repository files (README, docs, manifests, scripts, code) | Prompt injection: text that tells the model to ignore its task, cite fake files, insert links or leak other content; secrets committed to the repo. With AC26 this content reaches the model without any click by the developer. | IF repository content contains instructions, THEN the system shall treat it only as data, still produce the five sections, and show only paths and commands that pass AC17 and AC18; secrets are never sent or shown (→ AC17, AC18, NFR6, E15) |
| UT2 | Model output (text, lists, commands, diagram) | HTML or script injection in rendered Markdown; links to external sites; a diagram with click actions or links; invented paths and commands | IF model output contains raw HTML, scripts, non-http(s) links or diagram click actions or links, THEN the system shall show it as inert text, render no raw HTML or scripts, and draw the diagram without any interactive element (→ AC8, AC17, AC18) |
| UT3 | Run commands copied from repository files | The developer copies and runs a harmful command written by the repository's author | IF a command comes from the repository, THEN the system shall show it verbatim with its source file and the "Check them before you run them" hint, and never run it itself (→ AC12, AC13, E16) |
| UT4 | File paths used to build **Open** links | A crafted path (`../`, an absolute path, a full URL) that leads outside the repository's GitHub pages | IF a path is not a repository path that passes AC17, THEN the system shall show no **Open** button for it (→ AC11, AC17) |

## Open questions
| ID | Question | Options (recommended first) | Blocking? | For |
|----|----------|-----------------------------|-----------|-----|
| ~~OQ1~~ | resolved 2026-12-04: fixed checklist, the same for every repo → AC16, Non-goals | — | — | — |
| ~~OQ2~~ | resolved 2026-12-04: Share link dropped → ~~AC25~~, ~~US7~~, Non-goals | — | — | — |
| ~~OQ3~~ | resolved 2026-12-04: automatic once after the first index of a newly added repository, plus Regenerate and the changed-since banner → AC4, AC21, AC23, AC24, AC26–AC28 | — | — | — |
| ~~OQ4~~ | resolved 2026-12-04: GitHub at the tour's commit, new tab → AC11 | — | — | — |
| ~~OQ5~~ | resolved 2026-12-04: show good sections, mark broken ones → AC20 | — | — | — |
| ~~OQ6~~ | resolved 2026-12-04: one component diagram only → AC8, Non-goals | — | — | — |
| OQ7 | How is "one generation per repository" kept across tabs and restarts? How does the automatic generation hook into the first index of a new repository? How are the repository facts gathered within NFR3? How much of the existing scaffolding (stored tour, draft prompt, strings) is reused or replaced? | for implementation-planner | no | implementation-planner |
| ~~OQ8~~ | resolved 2026-12-04: 120 s, 60 000 input tokens, one LLM request per generation → NFR1–NFR3 | — | — | — |

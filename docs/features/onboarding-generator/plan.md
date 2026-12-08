# Onboarding Generator — implementation plan

Status: implemented (2026-12-04; verify INCOMPLETE, no NOT MET — see run.md) · Execution: multi-agent (user, 2026-12-04) · Spec: docs/features/onboarding-generator/spec.md (Spec ID onboarding-generator, approved, last change: untracked, not yet committed) · Size: L (new server module with 4 rings + 2-table migration + repo-intel hook + git adapter method, new client page with 8 components; ~60 files) · Packages: server, client · Branch: lab-05 (current branch; do not create a new one) · Base commit: f4d3640 · Date: 2026-12-04

## 1. Plannability check
| ID | Requirement (short quote) | Verdict | Evidence / note |
|----|---------------------------|---------|-----------------|
| AC1 | Sidebar item "Onboarding Tour" between Pull Requests and Project Context, active only on the tour page | plannable | `client/src/vendor/ui/nav.ts:21-28`, `client/src/components/app-shell/helpers.ts:29` (substring match also hits `/onboarding` Add repository, E14) |
| AC2 | Empty state title, one sentence naming five sections, Generate button | plannable | `client/messages/en/onboarding.json` `generate.*` reused, body rewritten |
| AC3 | Generate/Regenerate → five sections in order; success replaces saved tour | plannable | `onboarding` table (`server/src/db/schema/context.ts:123`) reused |
| AC4 | While generating (auto or manual) every open page shows disabled Generating…/Regenerating…, saved tour stays | plannable | server-held generation state + polling (P2) |
| AC5 | Breadcrumb, title, "Generated from index of N files · last refreshed …" + " · partial index" | plannable | N = `IndexState.filesIndexed` at generation start, partial = `status === 'partial'` |
| AC6 | On this page list, scroll + highlight in-view section | plannable | IntersectionObserver hook |
| AC7 | Cards expanded on open, header toggles | plannable | |
| AC8 | 1–3 paragraphs with code-style paths + one diagram of 3–12 components, or "Diagram not available for this tour." | plannable | structured diagram (P1); `client/src/components/mermaid-diagram/MermaidDiagram.tsx` reused |
| ~~AC9~~ | removed in spec | — | |
| AC10 | Critical paths 3–8 files with reason and Open | plannable | assumption on the minimum after grounding, see §3 |
| AC11 | Open → GitHub at the tour's commit, new tab | plannable | `client/src/lib/github-urls.ts` `githubBlobUrl` |
| AC12 | 1–10 numbered commands with copy button, source file, hint | plannable | |
| AC13 | Copy puts the exact command (no number) on the clipboard, "Copied" for 2 s | plannable | |
| ~~AC14~~ | removed in spec (merged into AC19) | — | |
| AC15 | Reading path 3–10 numbered files with "why" and Open | plannable | same minimum assumption as AC10 |
| AC16 | Fixed First tasks checklist, 4 exact items, not model-written | plannable | client i18n text (P6) |
| AC17 | A path is shown as a path only if file/folder exists or a pattern matches ≥1 file at the tour's commit | plannable | needs the full tree at the commit: `GitClient.listFilesAt` (P3); `server/src/vendor/shared/adapters.ts:227-265` has only per-path `entryKindsAt` |
| AC18 | Command shown only if its text appears in the named source file at the tour's commit | plannable | `GitClient.showFile(repo, sha, path, maxBytes)` |
| AC19 | Empty Critical paths / Run locally / Reading path → fixed messages | plannable | |
| AC20 | 1–3 of 4 written sections usable → save + show them, failed cards say "could not be generated" | plannable | per-section loose parsing (like `conventions/infrastructure/extraction-model.ts`) |
| AC21 | Whole failure (model error, timeout, restart, nothing usable) → saved tour unchanged, error + Try again on every visit until success | plannable | persisted generation row + boot reap |
| AC22 | Not cloned / being cloned or indexed / clone or index failed → "Repository is not ready yet", buttons disabled | plannable | "being cloned or indexed" read as an active clone/index job (assumption in §3) |
| AC23 | Index holds no source files → Generate disabled + "Nothing to tour…" | plannable | `filesIndexed === 0`; index covers JS/TS only (`server/src/modules/repo-intel/pipeline/walk.ts:7`, R5) |
| AC24 | Latest indexed commit ≠ tour's commit → banner + Regenerate | plannable | |
| ~~AC25~~ | removed in spec | — | |
| AC26 | First index of a new repo with ≥1 source file and a key → one automatic generation | plannable | hook in `server/src/modules/repo-intel/service.ts:58` handler registration |
| AC27 | No key for the Onboarding Tour provider → buttons disabled + message with Settings → API Keys link | plannable | `SECRET_KEY_BY_PROVIDER` (`server/src/modules/settings/domain/policies.ts:7`) |
| AC28 | Generation ends while the page is open → outcome shown without reload | plannable | polling (P2) |
| NFR1 | Stop and fail after 120 s | plannable | |
| NFR2 | ≤ 1 LLM request per generation, none on open | plannable | `completeStructured` defaults to `maxRetries 2` (`reviewer-core/src/llm/openrouter.ts:61`) → pass `maxRetries: 0`; SDK transport retries: assumption §3, R2 |
| NFR3 | ≤ 60 000 input tokens | plannable | cl100k tokenizer + 10% margin (R1) |
| NFR4 | Saved tour shown within 2 s | plannable | GET is DB-only (no git, no LLM) |
| NFR5 | Use the Settings "Onboarding Tour" provider/model | plannable | `container.featureModel(ws, 'onboarding')` (`server/src/platform/container.ts:345`) |
| NFR6 | Never send/store/show env files, private keys, credential-pattern text | plannable | allowlist + denylist + line redaction + output filter with the pr-self-review patterns (`server/src/modules/conventions/domain/secret-filter.ts`) |
| NFR7 | Keyboard operable, visible focus | plannable | global `:focus-visible` in `client/src/vendor/ui/styles.css:214` |
| NFR8 | Diagram text alternative; colour not the only cue | plannable | |
| NFR9 | One log line per generation with the listed fields | plannable | |
| UT1 | Repo content treated as data | plannable | `<untrusted>` wrapping with closing tags neutralised |
| UT2 | Model output inert: no raw HTML/scripts, no interactive diagram | plannable | structured diagram (P1), Markdown primitive (`client/src/vendor/ui/primitives/Markdown.tsx`) renders no raw HTML |
| UT3 | Commands shown verbatim with source + hint, never run | plannable | |
| UT4 | Crafted paths get no Open button | plannable | |

## 2. Recommendations
| ID | Recommendation | ACs | Why | Impact / cost | Decision |
|----|----------------|-----|-----|---------------|----------|
| P1 | The model returns the diagram as structured JSON (`components[]`, `connections[]`), not as raw mermaid text. The server validates it; the client builds the mermaid source and the text alternative from it. | AC8, AC17, NFR8, UT2 | No click directives, links or injected syntax can reach mermaid. AC17 can check each box's path. The NFR8 text comes from the same data. | Small: a pure builder + test on the client. The draft prompt's "mermaid rules" are dropped. | adopted (S5, S7, S13) |
| P2 | Live updates by **polling** `GET /repos/:repoId/onboarding` (every 2 s while generating or not ready, 5 s otherwise; paused in hidden tabs) instead of a new SSE channel | AC4, AC28 | No new event bus or SSE route. The same read serves first load and updates. Covers tabs opened before an automatic run starts. | One DB-only GET per tab every 5 s. SSE would need a per-repo bus, a route and a client EventSource hook. | adopted (user, 2026-12-04, Q2) (S10) |
| P3 | Add `GitClient.listFilesAt(repo, sha)` (one `git ls-tree -r`) for AC17. Alternative: per-path `entryKindsAt` and **no** glob patterns (patterns shown as plain text, which still meets AC17's "only if"). | AC17, UT4 | One call gives files, folders (prefixes) and pattern matching at the tour's commit. The tree listing also feeds the prompt's layout facts. | Port change in vendored `adapters.ts` (both copies) + simple-git + mock + 1 test | adopted (user, 2026-12-04, Q3) (S3) |
| P4 | Promote the credential patterns to `server/src/modules/_shared/domain/secret-patterns.ts`. `conventions/domain/secret-filter.ts` re-exports them, so its drift test stays unchanged. | NFR6 | Avoids a third copy of the pr-self-review patterns. Domain code may import `_shared/domain` (`server/.dependency-cruiser.cjs` rule `domain-is-pure`). | 2 files, no behaviour change in conventions | adopted (S2) |
| P5 | Promote `scanAgo` from `conventions/_components/ConventionsView/helpers.ts` to `client/src/lib/relative-time.ts` (second consumer). The conventions helper re-exports it. | AC5 | frontend-ui-architecture "colocate, then promote" | 1 new lib file + 1-line change in conventions | adopted (S10) |
| P6 | First tasks is client text in `messages/en/onboarding.json`, not stored with the tour | AC16 | Fixed product text, never model-written. Saves a contract field and storage. | none | adopted (S12, S14) |
| P7 | Generation runs in-process in the background with its own 120 s deadline. It does not run as a JobRunner job. | NFR1, NFR2, AC21 | JobRunner retries a failed handler twice and applies its own 120 s timeout (`server/src/platform/jobs.ts:41-42`). Both would break "one request" and the deadline. | none | adopted (S6) |
| P8 | Use an in-memory "running" set as the only guard, like conventions | AC4, AC21 | Simpler, but lost on restart, so AC21's "server restart" outcome can't be shown | — | rejected (DB claim + boot reap instead) |

## 3. Decisions (how)
| Topic | Decision |
|-------|----------|
| OQ7: one generation per repo across tabs and restarts | New table `onboarding_generations` (one row per repo). A start claims it with `INSERT … ON CONFLICT (repo_id) DO UPDATE SET status='running', … WHERE onboarding_generations.status <> 'running' RETURNING repo_id`, so a second claim from any tab, or the automatic path, gets `onboarding_in_progress`. Finishing is compare-and-set on `(repo_id, started_at, status='running')`, so a late result after a timeout is discarded. At module registration (before listen), `reapInterrupted()` marks leftover `running` rows `failed` with reason `interrupted` (E13, AC21). Single API instance per DB assumed, the same as the reviews reaper (`server/src/app.ts:79`). |
| OQ7: automatic run after the first index | New port `IndexEvents` in `modules/_shared/domain/index-events.ts`, implemented in-process in `platform/index-events.ts` and exposed as `container.indexEvents`. `RepoIntelService.registerIndexJobHandlers` wraps INDEX/REFRESH/RESYNC runners: it reads the index state before and after. `isFirstCompletedIndex(before, after)` = before has no `lastIndexedSha`, after has a non-empty sha and status `full`/`partial`. On true it emits `FirstIndexCompleted {repoId, sha, filesIndexed}`. The onboarding module subscribes and calls `startAutomatic(repoId)`. That call starts only if readiness is `ready` (≥1 source file, key present) and the repo has no tour and no generation row. Later syncs never emit (E10, E22). A re-added repo gets a new id, so it counts as new (E21). Pre-feature repos already have an indexed sha, so they are never "first" (Non-goals; R3). |
| OQ7: facts within 60k tokens | Facts are gathered at the index's `lastIndexedSha` through git objects. Inputs: tree listing via `listFilesAt` (dirs to depth 3 + root files, ≤ 400 entries); `repoIntel.getTopFilesByRank(id, 40)`; `getCriticalPaths`; cached `getRepoMap` (1 500 tokens). Allowlisted files via `showFile` (≤ 200 KB each): root `README*` (≤ 400 lines); `CONTRIBUTING*`; ≤ 4 `docs/**` files named setup/getting-started/development/install/running; `package.json` at depth ≤ 2 (≤ 6); `Makefile`, `justfile`, `Procfile`, `docker-compose*.y*ml`/`compose*.y*ml`, `Dockerfile`, `pyproject.toml`, `go.mod`, `Cargo.toml` at root (≤ 200 lines each); the top 8 ranked code files (≤ 120 lines). A sensitive-path denylist runs on top: `.env*`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, `id_rsa*`, `id_ed25519*`, `.npmrc`, `.pypirc`, `.netrc`, names containing `secret` or `credential`. Every line that matches the credential patterns is removed before sending (NFR6). The rendered prompt (system + user) is counted with `container.tokenizer` (cl100k) and fitted to a **54 000** target (10% margin under 60 000). Items are dropped lowest-priority first: code excerpts → docs → non-root manifests → repo map → ranked tail → tree tail; README and root manifests go last. |
| OQ7: scaffolding reuse / replacement | **Reused:** table `onboarding` (+3 columns); `server/src/prompts/onboarding.system.md` (rewritten for the 4 written sections, loaded with `platform/prompts.ts loadPromptTemplate`); FEATURE_MODELS `onboarding` entry unchanged (NFR5); `ranking.ts` `getTopFilesByRank`/`getCriticalPaths`/repo map via the `container.repoIntel` facade, unchanged; namespace `onboarding` in `client/messages/en/onboarding.json` (`addRepo.*` untouched, tour keys rewritten); `shell.json` `nav["onboarding-tour"]`; `components/mermaid-diagram` (+ `fallback` prop). **Replaced:** `Onboarding`, `OnboardingSection`, `OnboardingLink` in `contracts/knowledge.ts` (unused; only `server/test/contracts.test.ts` parses them) by `contracts/onboarding.ts`; `helpers.ts:29` substring check by a regex tied to the route. **Untouched:** dead `settings.json` sync strings (client INSIGHTS 2026-12-04). |
| Route and page | Client route `/repos/[repoId]/onboarding`; server `GET /repos/:repoId/onboarding` and `POST /repos/:repoId/onboarding/generate` (202). Generation is asynchronous for both triggers. |
| Readiness precedence | `not_ready` > `nothing_to_tour` > `no_api_key` > `ready` (pure `readinessOf`). `not_ready` = no clone path, OR an active clone/index job, OR index status not `full`/`partial`, OR `degraded`, OR empty `lastIndexedSha`. "Active job" = a `jobs` row of kind `clone`/`repo-intel-index`/`-refresh`/`-resync` with status `queued`/`running`, `payload->>'repoId'` = the repo, scheduled within the last 15 minutes. (assumed: AC22's "being cloned or indexed" read as an in-flight job; the window bounds stale rows, which JobRunner never reconciles after a restart, R4) |
| "Source files" (AC23, AC26) | `IndexState.filesIndexed > 0` (assumed: the index's own definition of a source file) |
| Tour's commit | `IndexState.lastIndexedSha` read when the generation starts; facts, AC17 and AC18 all use it; stored as `commit_sha`. Stale (AC24) = `tour.commit_sha !== latest lastIndexedSha`. |
| List bounds (AC10, AC12, AC15) | The prompt asks for the ranges. After grounding: duplicates removed, cut to the max (8 / 10 / 10). A list with fewer than the minimum left (3 / 1 / 3) becomes `[]`, so the card shows its AC19 message. (assumed: literal reading of "3 to 8" / "3 to 10" with AC17 taking precedence; R6) |
| Paragraph paths (AC8, AC17) | Inline code spans that look like paths (contain `/`, end in `.<ext>`, or contain `*`/`?`) stay code only if they resolve to a file, folder or matching pattern at the commit. Otherwise the backticks are removed (plain text) and counted as removed. Non-path spans (e.g. `db`) stay code. Markdown links and images become their text. Paragraphs are capped at 3; 0 paragraphs makes the section unusable. |
| Diagram (AC8, P1) | Model gives `components[{label, path?}]`, `connections[{from, to}]` (from/to = label or index). Server: labels are trimmed, control chars stripped, capped at 40 chars. A label containing `/` is treated as a path: grounded → `path` = it, `label` = basename; ungrounded → component dropped. Ungrounded `path` → set to null. Ids are regenerated `c0…`. Dangling or self edges are dropped, duplicates removed. Diagram = null when components < 3 or > 12 or no connection is left. |
| Patterns | Minimal glob matcher in `domain/paths.ts` (`*`, `**`, `?`) over the tree listing. Pattern rows are not list items (lists hold files/folders only, so every Open has one target). |
| Commands (AC18, UT3) | `source` must be one of the files read for this generation. The command is trimmed, a leading `$ ` is removed, whitespace is collapsed, and it must be a substring of the source content (also whitespace-collapsed). Commands containing credential-pattern text are dropped. They are stored and shown verbatim and never executed. |
| Section usability (AC20, AC21) | Each of the 4 sections is parsed on its own from a loose draft. Unusable = wrong shape/type or (architecture) no paragraph. An empty list after grounding is still *usable* (AC19). 0 usable → generation fails with `no_usable_sections`; 1–3 → saved with failed sections marked; 4 → full. |
| Failure reasons | `timeout`, `no_credentials`, `model_unavailable`, `unreadable_answer`, `no_usable_sections`, `interrupted`, `internal_error`. Each has a message key in the client (AC21 `<reason>`). |
| One LLM request (NFR2) | Exactly one `completeStructured` call with `maxRetries: 0`; none on GET. (assumed: the OpenAI SDK's own transport retries of a request that got no answer are not extra requests; R2) |
| Deadline (NFR1) | `GENERATION_TIMEOUT_MS = 120_000` covers gathering + model + grounding. The model call gets the time remaining as `timeoutMs`. The deadline is injectable in tests. |
| Live updates (P2) | TanStack `refetchInterval(view)`: 2 000 ms while `generation.status === 'running'` or `readiness === 'not_ready'`, else 5 000 ms; `refetchIntervalInBackground: false` (refetch on focus). |
| Open (AC11, NFR7) | A `<button>` calling `window.open(url, "_blank", "noopener,noreferrer")`, so Enter and Space both work. Files use `githubBlobUrl(full_name, commit_sha, path)`; folders use the new `githubTreeUrl`. |
| Copy (AC13) | `navigator.clipboard.writeText(command)`; button label "Copied" for 2 000 ms (`useCopyFeedback`, timer cleared on unmount). |
| Diagram a11y (NFR8) | Diagram container `role="img"` + `aria-describedby` pointing at a visually hidden "Components: …. Connections: a → b, …" text built from the same data. All boxes use the same mermaid style, so labels carry the meaning. |
| Buttons in non-ready states (AC22, AC23, AC27) | The header always shows the primary action (Generate when there is no tour, Regenerate when there is one). It is disabled unless readiness is `ready` and nothing is running. State messages show in the body, or as a notice above the tour. |
| Persisted tour JSON | Domain sections serialised in `onboarding.json`; infrastructure mapper parses them with a Zod schema; unreadable stored JSON → treated as no tour (logged). |
| Untrusted wrapping (UT1) | All repo-derived text, including paths and the tree listing, goes inside `wrapUntrusted('repo-…', text)` after neutralising every `</untrusted>` variant (`/<\/\s*untrusted\s*>/gi`). Only DevDigest's own labels sit outside. |

## 4. Design

```
Automatic:  JobRunner INDEX/REFRESH/RESYNC handler (repo-intel)
              └─ RepoIntelService wrapper: before/after IndexState → isFirstCompletedIndex
                   └─ container.indexEvents.emitFirstIndexCompleted({repoId, sha, filesIndexed})
                        └─ (listener, onboarding/index.ts) OnboardingService.startAutomatic(repoId)
Manual:     client Regenerate → useGenerateOnboarding → POST /repos/:repoId/onboarding/generate
              └─ http/routes.ts → OnboardingService.startManual(ws, repoId) → 202 OnboardingView
Both:       service: readinessOf(...) → repo.claimGeneration (conditional upsert)
              └─ void execute(...).catch(logError)
                   ├─ facts.gather(ref, sha)    [repoIntel facade + git listFilesAt/showFile, allowlist, redaction]
                   ├─ model.generate(...)       [one completeStructured, maxRetries 0, deadline]
                   ├─ normalizeDraft → groundSections (AC17/AC18 vs tree + sources)
                   └─ repo.completeGeneration (tx: upsert tour + status succeeded, CAS) | repo.failGeneration (CAS)
                   └─ log(one line, NFR9)
Read:       OnboardingTourView → useOnboardingTour (polls) → GET /repos/:repoId/onboarding
              └─ service.view(ws, repoId): repo, index state, busy jobs, key check, generation row, tour → presenter
```

**Why this shape.** Every rule (readiness, grounding, bounds, budget, sanitising) is a pure domain function, unit-tested without mocks. The service only sequences ports. Polling reuses one read endpoint for first paint, multi-tab state and outcomes. An in-process event keeps repo-intel unaware of onboarding (no cross-module import) and avoids JobRunner retries.

**Alternatives rejected:** SSE bus (P2); JobRunner job for the generation (P7); in-memory guard only (P8); raw mermaid from the model (P1); first-index detection by "no index-state row before" (the indexer writes a `no_clone` degraded row before the first clone finishes, `repo-intel/pipeline/full.ts:96`); a `CloneSampleSource`-style working-tree read (the working tree can differ from the indexed commit).

### API and contracts
Designed here from the spec's ACs and Workflow diagrams.
| Interface | Kind | Shape (fields, errors) | Producer → consumer | Covers |
|-----------|------|------------------------|---------------------|--------|
| `GET /repos/:repoId/onboarding` | route | params `{repoId: uuid}` → 200 `OnboardingView`; 404 `repo_not_found`; 422 `validation_error`. No git, no LLM. | server → client (polled) | AC2, AC4, AC5, AC20–AC24, AC27, AC28, NFR2, NFR4 |
| `POST /repos/:repoId/onboarding/generate` | route | no body (no body schema) → 202 `OnboardingView` (`generation.status: 'running'`, `trigger: 'manual'`); 404 `repo_not_found`; 409 `onboarding_in_progress` / `onboarding_repo_not_ready` / `onboarding_nothing_to_tour` / `onboarding_no_api_key` (details `{provider}`) | client → server | AC3, AC4, AC22, AC23, AC27, E9 |
| `OnboardingView` | Zod contract (`contracts/onboarding.ts`) | `{ repo_full_name, repo_name, readiness: 'ready'\|'not_ready'\|'nothing_to_tour'\|'no_api_key', provider: Provider, latest_indexed_sha: string\|null, stale: boolean, generation: { status: 'idle'\|'running'\|'failed', trigger: 'auto'\|'manual'\|null, started_at: string\|null, failure: OnboardingFailureReason\|null }, tour: OnboardingTour\|null }` | server → client | AC2–AC5, AC20–AC24, AC27, AC28 |
| `OnboardingTour` | Zod contract | `{ commit_sha, files_indexed: int, index_partial: boolean, generated_at: ISO, architecture: {status:'ok', paragraphs: string[], diagram: OnboardingDiagram\|null} \| {status:'failed'}, critical_paths: {status:'ok', items: OnboardingFileItem[]} \| {status:'failed'}, run_locally: {status:'ok', items: OnboardingCommand[]} \| {status:'failed'}, reading_path: {status:'ok', items: OnboardingFileItem[]} \| {status:'failed'} }`; `OnboardingFileItem {path, kind: 'file'\|'dir', reason}`; `OnboardingCommand {command, source}`; `OnboardingDiagram {components: {id, label, path: string\|null}[], connections: {from, to}[]}`; `OnboardingFailureReason` enum (§3) | server → client | AC3, AC5, AC8, AC10–AC12, AC15, AC17–AC20 |
| `FirstIndexCompleted` | in-process event (`IndexEvents` port) | `{repoId, sha, filesIndexed}`; listeners are fire-and-forget, errors logged | repo-intel → onboarding | AC26 |
| `GitClient.listFilesAt(repo, sha)` | adapter port (`vendor/shared/adapters.ts`) | `Promise<string[]>` (blob paths, `ls-tree -r -z --name-only --full-tree`); throws `code` `missing_object` \| `invalid_argument` | adapters → onboarding infra | AC17, UT4 |
| `TourDraft` | LLM structured output (`schemaName: 'OnboardingTourDraft'`) | `{architecture?, critical_paths?, run_locally?, reading_path?}`, each `z.unknown()` (shape in the system prompt) | LLM → onboarding domain | AC8, AC10, AC12, AC15, AC20, UT2 |
| `onboarding` (+ `commit_sha text not null`, `files_indexed integer not null`, `index_partial boolean not null default false`), `onboarding_generations` (`repo_id uuid pk fk repos on delete cascade`, `status text` running\|failed\|succeeded, `trigger text` auto\|manual, `started_at timestamptz not null`, `finished_at timestamptz`, `failure_reason text`) | DB tables | — | onboarding infra | AC3, AC5, AC21, AC24, E13, E21 |

### Impact map
| Package | Ring / folder | File | New / Changed | Skills (implementer set) | Step | ACs | Stream |
|---------|---------------|------|---------------|--------------------------|------|-----|--------|
| server | vendor/shared | `server/src/vendor/shared/contracts/onboarding.ts` | New | zod, typescript-expert | S1 | AC3, AC5, AC20, AC21, AC24, AC27 | W1 |
| server | vendor/shared | `server/src/vendor/shared/contracts/knowledge.ts` | Changed | zod | S1 | AC3 | W1 |
| server | vendor/shared | `server/src/vendor/shared/index.ts` | Changed | zod | S1 | AC3 | W1 |
| client | vendor/shared | `client/src/vendor/shared/contracts/onboarding.ts`, `…/knowledge.ts`, `…/index.ts` | New / Changed (copy) | zod | S1 | AC3 | W1 |
| server | test | `server/test/contracts.test.ts` | Changed | typescript-expert | S1 | AC3 | W1 |
| server | _shared/domain | `server/src/modules/_shared/domain/secret-patterns.ts` | New | onion-architecture, typescript-expert | S2 | NFR6 | W2 |
| server | conventions/domain | `server/src/modules/conventions/domain/secret-filter.ts` | Changed | onion-architecture | S2 | NFR6 | W2 |
| server | _shared/domain | `server/src/modules/_shared/domain/index-events.ts` | New | onion-architecture | S2 | AC26 | W2 |
| server | platform | `server/src/platform/index-events.ts` | New | onion-architecture, typescript-expert | S2 | AC26 | W2 |
| server | platform | `server/src/platform/container.ts` | Changed | onion-architecture | S2, S9 | AC26, AC27 | W2 |
| server | _shared | `server/src/modules/_shared/job-kinds.ts` | Changed | onion-architecture | S2 | AC22 | W2 |
| server | repos/application, repos/domain | `server/src/modules/repos/application/repos.service.ts`, `server/src/modules/repos/domain/constants.ts` | Changed | onion-architecture | S2 | AC22 | W2 |
| server | test | `server/test/index-events.test.ts` | New | typescript-expert | S2 | AC26 | W2 |
| server | vendor/shared | `server/src/vendor/shared/adapters.ts` + `client/src/vendor/shared/adapters.ts` | Changed (copy) | zod, typescript-expert | S3 | AC17 | W2 |
| server | adapters | `server/src/adapters/git/simple-git.ts`, `server/src/adapters/mocks.ts` | Changed | onion-architecture, typescript-expert | S3 | AC17, UT4 | W2 |
| server | test | `server/test/git-list-files-at.test.ts` | New | typescript-expert | S3 | AC17 | W2 |
| server | db | `server/src/db/schema/context.ts`, `server/src/db/schema.ts` | Changed | postgresql-table-design, drizzle-orm-patterns | S4 | AC3, AC5, AC21, AC24 | W2 |
| server | db/migrations | `server/src/db/migrations/0019_*.sql` + `meta/*` (generated) | New | postgresql-table-design | S4 | AC3, AC21 | W2 |
| server | onboarding/domain | `server/src/modules/onboarding/domain/{types,policies,errors,ports,paths,facts,normalize,grounding}.ts` | New | onion-architecture, typescript-expert | S5 | AC8, AC10, AC12, AC15, AC17–AC20, AC22–AC24, AC26, AC27 | W2 |
| server | test | `server/test/onboarding-domain-{policies,facts,normalize,grounding}.test.ts` | New | typescript-expert | S5 | same | W2 |
| server | onboarding/application | `server/src/modules/onboarding/application/onboarding.service.ts` | New | onion-architecture, typescript-expert | S6 | AC3, AC4, AC20, AC21, AC26, NFR1, NFR2, NFR9 | W2 |
| server | test | `server/test/onboarding-service.test.ts` | New | typescript-expert | S6 | same | W2 |
| server | onboarding/infrastructure | `server/src/modules/onboarding/infrastructure/{onboarding.repository,mappers,facts-source,tour-model}.ts` | New | onion-architecture, drizzle-orm-patterns, zod, typescript-expert | S7 | AC3, AC5, AC17, AC18, AC21, NFR1–NFR3, NFR5, NFR6 | W2 |
| server | prompts | `server/src/prompts/onboarding.system.md` | Changed | — | S7 | AC8, AC10, AC12, AC15, UT1 | W2 |
| server | test | `server/test/onboarding-{tour-model,facts-source}.test.ts`, `server/test/onboarding-repository.it.test.ts` | New | typescript-expert | S7 | same | W2 |
| server | onboarding/http + factory | `server/src/modules/onboarding/http/{routes,schemas,presenter}.ts`, `server/src/modules/onboarding/index.ts` | New | onion-architecture, fastify-best-practices, zod, typescript-expert | S8 | AC2–AC4, AC21–AC24, AC27, AC28 | W2 |
| server | modules registry, platform | `server/src/modules/index.ts`, `server/src/platform/errors.ts` | Changed | onion-architecture, fastify-best-practices | S8 | AC3, AC22, AC23, AC27 | W2 |
| server | test | `server/test/onboarding-routes.it.test.ts` | New | typescript-expert | S8 | same | W2 |
| server | repo-intel | `server/src/modules/repo-intel/{indexing,service,deps}.ts` | Changed | onion-architecture, typescript-expert | S9 | AC26 | W2 |
| server | test | `server/test/repo-intel-first-index.test.ts` | New | typescript-expert | S9 | AC26 | W2 |
| client | lib/hooks | `client/src/lib/hooks/onboarding.ts` + `onboarding.test.tsx` | New | frontend-ui-architecture, react-best-practices, typescript-expert, react-testing-library | S10 | AC3, AC4, AC28 | W3 |
| client | lib | `client/src/lib/github-urls.ts` (+ `github-urls.test.ts` new), `client/src/lib/relative-time.ts` (+ `relative-time.test.ts`) | Changed / New | frontend-ui-architecture, typescript-expert | S10 | AC5, AC11 | W3 |
| client | app (conventions) | `client/src/app/repos/[repoId]/conventions/_components/ConventionsView/helpers.ts` | Changed | frontend-ui-architecture, next-best-practices | S10 | AC5 | W3 |
| client | vendor/ui (vendored) | `client/src/vendor/ui/nav.ts` | Changed | typescript-expert | S11 | AC1 | W3 |
| client | components/app-shell | `client/src/components/app-shell/helpers.ts`, `nav.test.ts` | Changed | frontend-ui-architecture, react-testing-library | S11 | AC1, E14 | W3 |
| client | messages | `client/messages/en/onboarding.json` | Changed | — | S12 | AC2, AC5, AC12, AC16, AC19–AC24, AC27 | W3 |
| client | components | `client/src/components/mermaid-diagram/MermaidDiagram.tsx` (+ `MermaidDiagram.test.tsx` new) | Changed | frontend-ui-architecture, react-best-practices, react-testing-library | S13 | AC8 | W3 |
| client | app/onboarding/_components | `ArchitectureSection/{ArchitectureSection.tsx,helpers.ts,helpers.test.ts,ArchitectureSection.test.tsx,styles.ts,index.ts}` | New | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S13 | AC8, AC17, NFR8, UT2 | W3 |
| client | app/onboarding/_components | `TourCard/*`, `OnThisPage/*` (+`hooks/useActiveSection.ts`), `FileListSection/*`, `RunLocallySection/*` (+`hooks/useCopyFeedback.ts`), `FirstTasksSection/*` | New | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S14 | AC6, AC7, AC10–AC13, AC15, AC16, AC19, AC20, NFR7, UT3, UT4 | W3 |
| client | app/onboarding | `client/src/app/repos/[repoId]/onboarding/{page.tsx,constants.ts}`, `_components/OnboardingTourView/*`, `_components/TourNotices/*` | New | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S15 | AC2–AC5, AC21–AC24, AC27, AC28, NFR4 | W3 |

### Constraints
- **C1** Onion rings: domain is pure (imports only own domain, `_shared/domain`, `import type` from `@devdigest/shared`). Application depends on ports only, never `Container`. Drizzle only in infrastructure. Fastify only in http. Concrete classes are built only in `onboarding/index.ts` and `platform/container.ts`. No import from another module's folder. The architecture test stays green with an empty baseline. — source: skill `onion-architecture`, `server/.dependency-cruiser.cjs`, server/CLAUDE.md
- **C2** Contracts change in `server/src/vendor/shared` first, then are copied byte-identical to `client/src/vendor/shared` (`scripts/check-contracts.sh`). — source: root CLAUDE.md
- **C3** Client imports from `@devdigest/shared` are `import type` only; section order and failure reasons are mirrored locally as typed constants. — source: client INSIGHTS 2026-11-20 (runtime import 500s the dev build)
- **C4** No literal UI text: every string in `client/messages/en/onboarding.json`. Shared `components/` take translated strings or nodes as props (MermaidDiagram `fallback`). — source: client CLAUDE.md, client INSIGHTS 2026-11-20 (i18n in shared components)
- **C5** Server data only through `lib/hooks/onboarding.ts` with a `queryOptions` factory, no fetch in components, no query data copied into state, `"use client"` never on helpers/constants/styles/types. — source: skill `frontend-ui-architecture`
- **C6** `client/src/vendor/ui/nav.ts` is vendored. The NAV item is added as a noted vendored change. — source: client CLAUDE.md "Do not touch", client INSIGHTS 2026-11-26 (sidebar entries)
- **C7** Every promise the server does not await (background generation, event listeners) gets a `.catch` that logs. — source: server INSIGHTS 2026-11-20 (unhandled rejection kills the API), onion skill "Background work"
- **C8** New error codes go into `DOMAIN_STATUS` (`server/src/platform/errors.ts`; unmapped → 400). Body is `{error:{code,message,details}}`. Lists are plain arrays. POST has no body schema (the body arrives as `null`). — source: server INSIGHTS 2026-11-26 (API contract), 2026-11-25 (Fastify null body)
- **C9** Log functions are built from `app.log` in the module factory and passed into the service at construction. — source: server INSIGHTS 2026-11-28
- **C10** The migration is pure adds (new columns + new table) so `pnpm db:generate` needs no TTY. Never `docker compose down -v`. — source: server INSIGHTS 2026-11-26, root CLAUDE.md
- **C11** Hermetic tests (MockLLMProvider / MockGitClient / fakes, no network). Concurrency tests await an "entered" promise from the fake, never a fixed sleep. — source: server CLAUDE.md, server INSIGHTS 2026-11-26 (flaky concurrency test)
- **C12** Fake credentials in tests are built at runtime (`` `sk-ant-${'a1B2'.repeat(8)}` ``) or carry `pr-self-review: allow-secret`. — source: root INSIGHTS 2026-11-24
- **C13** `npx eslint` runs in every touched package; no `eslint-disable` without a live finding. — source: root INSIGHTS 2026-11-24 (linting)
- **C14** Exactly one `completeStructured` call per generation with `maxRetries: 0`; none on read. — source: NFR2, `reviewer-core/src/llm/openrouter.ts:61`
- **C15** All repo-derived text goes only inside `<untrusted>` blocks with every closing-tag variant neutralised. The system prompt says untrusted content is data. — source: UT1, `reviewer-core/src/prompt.ts:30,79`
- **C16** One source for credential patterns. `server/test/conventions-domain-filters.test.ts` (drift check vs `.claude/skills/pr-self-review/scripts/checks.mjs`) keeps passing unchanged. — source: NFR6, P4
- **C17** Package managers: server global `pnpm`, client `npx -y pnpm@10`. — source: root CLAUDE.md, root INSIGHTS 2026-11-20, server INSIGHTS 2026-11-24 (pnpm store)
- **C18** Integration tests under OrbStack: `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true`; DB tests end in `.it.test.ts`. — source: root INSIGHTS 2026-11-20, server INSIGHTS 2026-11-25, TESTING.md
- **C19** Client tests: `beforeEach(() => { …; })` block bodies. With fake timers and TanStack, set `notifyManager.setScheduler(queueMicrotask)`. — source: client INSIGHTS 2026-11-26, 2026-11-25
- **C20** Failure reason codes: the client known-reason list and `onboarding.json` `errors.*` keys change together; unknown → `errors.internal_error`. — source: client INSIGHTS 2026-11-28 (reason codes)
- **C21** Do not touch `platform/local-only.ts`, the 127.0.0.1 binding, helmet/rate-limit, `platform/grounding.ts`, `platform/prompt.ts`. — source: server CLAUDE.md "Do not touch"
- **C22** The tour is keyed by repo id only; nothing is attached to the workspace-global agents or skills. — source: root INSIGHTS 2026-12-04 (per-repo data)
- **C23** When one border side differs, write all sides as longhands in inline styles. A Markdown `<code>` restyle needs a scoped `<style>` with `!important`. — source: client INSIGHTS 2026-11-20 (style shorthands), 2026-12-04 (Markdown primitive)
- **C24** Don't create a branch; work on `lab-05`. — source: brief, user memory

## 5. Implementation plan
Each step compiles and is testable on its own; order matters only where "depends on" says so. Server commands run from `server/`, client commands from `client/`.

### S1. Onboarding contracts (replace the unused `Onboarding*` DTOs) — package: server (contracts, both vendor copies) · depends on: — · stream: W1
- **Covers:** AC3, AC5, AC8, AC10, AC12, AC15, AC20, AC21, AC22, AC23, AC24, AC27, AC28 (API shape they need)
- **Files:** `server/src/vendor/shared/contracts/onboarding.ts` (new), `server/src/vendor/shared/contracts/knowledge.ts` (changed: delete the `// ---- Onboarding ----` block and fix the header comment), `server/src/vendor/shared/index.ts` (changed: `export * from './contracts/onboarding.js';`, comment line), the same three files under `client/src/vendor/shared/` (byte-identical copy), `server/test/contracts.test.ts` (changed)
- **Change:** define the Zod schemas from §4 "API and contracts": `OnboardingReadiness`, `OnboardingFailureReason`, `OnboardingGeneration`, `OnboardingFileItem`, `OnboardingCommand`, `OnboardingDiagram`, the four section unions (`status` discriminator), `OnboardingTour`, `OnboardingView`, with inferred types. The file imports only `zod` plus `Provider` from `./knowledge.js`. Copy with `cp -R ../server/src/vendor/shared/. src/vendor/shared/` from `client/`.
- **Skills to apply:** zod, typescript-expert
- **Rules that must hold:** C2, C3
- **Tests:** `server/test/contracts.test.ts`: replace the old `Onboarding.parse` case with an `OnboardingView` round-trip (tour with one failed section, null tour + failed generation) and a reject case (unknown readiness).
- **Done when:** `pnpm exec vitest run test/contracts.test.ts` passes · `diff -r server/src/vendor/shared client/src/vendor/shared` (from repo root) prints nothing · `npx eslint src/vendor/shared` clean

### S2. Shared kernel: secret patterns, index events, clone job kind, container helpers — package: server · depends on: — · stream: W2
- **Covers:** AC26, AC27, AC22, NFR6
- **Files:** `server/src/modules/_shared/domain/secret-patterns.ts` (new: move `SECRET_PATTERNS`, `GENERIC_SECRET`, `containsSecret` here), `server/src/modules/conventions/domain/secret-filter.ts` (changed: `export { SECRET_PATTERNS, GENERIC_SECRET, containsSecret } from '../../_shared/domain/secret-patterns.js'`; keep `dropSecrets`), `server/src/modules/_shared/domain/index-events.ts` (new: `interface FirstIndexCompleted { repoId: string; sha: string; filesIndexed: number }`, `interface IndexEvents { onFirstIndexCompleted(l: (e: FirstIndexCompleted) => void \| Promise<void>): void; emitFirstIndexCompleted(e: FirstIndexCompleted): void }`), `server/src/platform/index-events.ts` (new: `InProcessIndexEvents` taking `logError(event, err)`; emit calls every listener in try/catch and attaches `.catch` to a returned promise), `server/src/platform/container.ts` (changed: `get indexEvents(): IndexEvents` singleton logging via `this.logger.warn`; `async hasLlmKey(provider: Provider): Promise<boolean>` = `overrides.llm?.[provider]` present OR `!!(await this.secrets.get(SECRET_KEY_BY_PROVIDER[provider]))`), `server/src/modules/_shared/job-kinds.ts` (changed: `export const CLONE_JOB_KIND = 'clone'`), `server/src/modules/repos/application/repos.service.ts` (changed: import `CLONE_JOB_KIND` from `_shared/job-kinds.js`), `server/src/modules/repos/domain/constants.ts` (changed: remove `CLONE_JOB_KIND`), `server/test/index-events.test.ts` (new)
- **Skills to apply:** onion-architecture (references/composition-root.md), typescript-expert
- **Rules that must hold:** C1, C7, C9, C16
- **Tests:** `index-events.test.ts`: two listeners both get the event; a throwing listener and a rejecting async listener are logged and don't stop the others or throw from `emit`. Existing `conventions-domain-filters.test.ts` still passes (NFR6 single source).
- **Done when:** `pnpm exec vitest run test/index-events.test.ts test/conventions-domain-filters.test.ts` passes · `npx eslint src/modules/_shared src/platform/index-events.ts src/platform/container.ts src/modules/repos src/modules/conventions/domain` clean

### S3. `GitClient.listFilesAt` — package: server · depends on: S1 (W1 done) · stream: W2
- **Covers:** AC17, UT4
- **Files:** `server/src/vendor/shared/adapters.ts` + `client/src/vendor/shared/adapters.ts` (changed, byte-identical: add `listFilesAt(repo: RepoRef, sha: string): Promise<string[]>` with a doc comment), `server/src/adapters/git/simple-git.ts` (changed), `server/src/adapters/mocks.ts` (changed: `MockGitClient.listFilesAt` returns `opts.treeFiles ?? Object.keys(opts.showFiles ?? {})`, sorted), `server/test/git-list-files-at.test.ts` (new)
- **Change:** validate `sha` as 40-hex (`invalid_argument`). Run `g.raw(['ls-tree', '-r', '-z', '--name-only', '--full-tree', '--end-of-options', sha])`, split on `\0`, drop empty entries. Map "bad object…" errors to `missing_object` like `entryKindsAt`.
- **Skills to apply:** onion-architecture (adapters behind ports), typescript-expert, zod (vendored file)
- **Rules that must hold:** C1, C2, C11
- **Tests:** `git-list-files-at.test.ts` (temp repo, as in `git-entry-kinds.test.ts`): lists nested files at a commit; a file added after that commit is absent; bad sha → `invalid_argument`; unknown sha → `missing_object`.
- **Done when:** `pnpm exec vitest run test/git-list-files-at.test.ts test/git-entry-kinds.test.ts` passes · `npx eslint src/adapters/git src/adapters/mocks.ts src/vendor/shared/adapters.ts` clean

### S4. Schema + migration — package: server · depends on: — · stream: W2
- **Covers:** AC3, AC5, AC21, AC24 (+ E13, E21)
- **Files:** `server/src/db/schema/context.ts` (changed: `onboarding` + `commitSha text('commit_sha').notNull()`, `filesIndexed integer('files_indexed').notNull()`, `indexPartial boolean('index_partial').notNull().default(false)`; new `onboardingGenerations` per §4), `server/src/db/schema.ts` (changed: import/export `onboardingGenerations`), `server/src/db/migrations/0019_*.sql` + `meta/` (generated)
- **Change:** schema edit, then `pnpm db:generate` (pure adds; the `onboarding` table has no writer today, so NOT NULL adds are safe). Status/trigger as `text(…, { enum: [...] })` like `jobs.status`. FK `onDelete: 'cascade'`.
- **Skills to apply:** postgresql-table-design, drizzle-orm-patterns
- **Rules that must hold:** C10
- **Tests:** covered by `onboarding-repository.it.test.ts` (S7), which runs migrations on a fresh container.
- **Done when:** `pnpm db:generate` creates exactly one new migration with only `ALTER TABLE "onboarding" ADD COLUMN …` and `CREATE TABLE "onboarding_generations"` · `npx eslint src/db/schema src/db/schema.ts` clean

### S5. Onboarding domain — package: server · depends on: S2 · stream: W2
- **Covers:** AC8, AC10, AC12, AC15, AC17, AC18, AC19, AC20, AC22, AC23, AC24, AC26, AC27 (+ NFR3, NFR6, UT1, UT2, UT3, UT4, E3, E5, E8, E12, E15, E16)
- **Files:** `server/src/modules/onboarding/domain/types.ts`, `policies.ts`, `errors.ts`, `ports.ts`, `paths.ts`, `facts.ts`, `normalize.ts`, `grounding.ts` (all new); tests `server/test/onboarding-domain-policies.test.ts`, `onboarding-domain-facts.test.ts`, `onboarding-domain-normalize.test.ts`, `onboarding-domain-grounding.test.ts` (new)
- **Change:**
  - `types.ts`: `TourRepo {id, workspaceId, owner, name, fullName, cloned}`, `IndexSnapshot {status, degraded, sha, filesIndexed, partial}`, `Readiness`, `GenerationTrigger`, `GenerationRecord {status, trigger, startedAt, finishedAt, failureReason}`, `FailureReason`, `FileItem`, `Command`, `Diagram`, `SectionResult<T>`, `TourSections`, `Tour`, `FactFile {path, kind: 'readme'|'doc'|'manifest'|'code', content}`, `RepoFacts`, `RepoTree`.
  - `policies.ts`: constants `GENERATION_TIMEOUT_MS = 120_000`, `TOKEN_LIMIT = 60_000`, `TOKEN_TARGET = 54_000`, `BUSY_WINDOW_MS = 15 * 60_000`, bounds `{paragraphs:[1,3], components:[3,12], critical:[3,8], commands:[1,10], reading:[3,10]}`. Functions: `readinessOf({repo, busy, index, hasKey}): Readiness` (§3 precedence), `isStale(tour, index)`, `autoRunAllowed({readiness, hasTour, hasGeneration})`, `outcomeOf(sections): 'ok'|'partial'|'failed'`.
  - `errors.ts`: `OnboardingRepoNotReady` (`onboarding_repo_not_ready`), `OnboardingNothingToTour` (`onboarding_nothing_to_tour`), `OnboardingNoApiKey` (`onboarding_no_api_key`, details `{provider}`), `OnboardingInProgress` (`onboarding_in_progress`), `GenerationFailed(reason)` (`onboarding_generation_failed`, internal); re-export `RepoNotFound`.
  - `ports.ts`: `OnboardingRepository` (`findRepo(ws, id)`, `findRepoById(id)`, `isRepoBusy(id, since)`, `getTour`, `getGeneration`, `claimGeneration(id, trigger, startedAt): Promise<boolean>`, `completeGeneration(id, startedAt, tour): Promise<boolean>`, `failGeneration(id, startedAt, reason): Promise<boolean>`, `failAllRunning(reason): Promise<number>`), `IndexReader { state(repoId): Promise<IndexSnapshot> }`, `ModelAccess { resolve(ws): Promise<{provider, model}>; hasKey(provider): Promise<boolean> }`, `RepoFactsSource { gather(repo: TourRepo, sha): Promise<RepoFacts> }`, `TourModel { generate({workspaceId, facts, timeoutMs}): Promise<{model: string; draft: unknown}> }`.
  - `paths.ts`: `normalizeRepoPath(raw): string | null` (rejects absolute, `..`, `\`, `scheme:`, control chars; strips `./` and a trailing `/`), `buildRepoTree(files)`, `resolvePath(tree, p): 'file'|'dir'|'pattern'|null`, `matchesGlob(pattern, path)` (`*`, `**`, `?`).
  - `facts.ts`: `isSensitivePath`, `selectFactFiles(tree, rankedPaths)` (allowlist + caps from §3), `redactSecretLines(text)` (uses `_shared/domain/secret-patterns`), `truncateLines`, `fitFactsToBudget(facts, render: (f) => string, count: (s) => number, target)` dropping in the §3 priority order.
  - `normalize.ts`: `normalizeDraft(raw: unknown)` → per-section `usable | failed`. Sanitises text: strip control chars, markdown links/images → text, length caps, drop items/paragraphs/commands containing secrets. Applies the diagram rules from §3.
  - `grounding.ts`: `groundSections(draft, {tree, sources: Map<path, content>}) → {sections: TourSections, removed: {paths, commands}}`. Applies the paragraph code-span rule, list path checks (file/dir only, dedupe, max cut, below-min → `[]`), diagram component paths, and command source/substring checks.
- **Skills to apply:** onion-architecture (domain purity), typescript-expert
- **Rules that must hold:** C1, C12, C15 (facts are plain data here), C16, C22
- **Tests:**
  - **policies:**
    - AC22: no clone, busy, failed index, degraded and empty sha each → `not_ready`.
    - AC23: `filesIndexed 0` → `nothing_to_tour`.
    - AC27: no key → `no_api_key`.
    - Precedence order holds.
    - AC24: `isStale` is true only when the shas differ.
    - AC26: `autoRunAllowed` is false with an existing tour, an existing generation row, or a non-ready readiness.
  - **facts:**
    - NFR6: `.env`, `.env.local`, `id_rsa`, `x.pem` are never selected; README/package.json/compose are selected.
    - NFR6: credential lines are redacted, with fixtures built at runtime.
    - NFR3/E5: with a 12 000-path tree and a counter of `len/4`, the rendered size is ≤ `TOKEN_TARGET` and README survives longest.
  - **normalize:**
    - AC20: one bad section → that section failed, the others usable.
    - AC8/E12: 2 or 13 components → diagram null.
    - AC8: dangling edges are dropped; zero connections → null.
    - UT2: `[x](javascript:…)` and `![i](http://…)` become text.
    - Secret text dropped.
  - **grounding:**
    - AC17: unknown file in a list is removed; unknown path span in a paragraph loses its backticks; a folder is kept as `dir`; `src/api/*` matching ≥1 file stays code.
    - AC18: a command absent from its source is removed, and so is a command whose source wasn't read.
    - UT4: `../etc/passwd`, `/abs`, `https://x` are rejected.
    - AC10/AC15: 9 items → 8; 2 grounded → `[]`.
    - AC19: all removed → `[]`.
    - E15: injected fake path dropped.
    - The `removed` counts are correct.
- **Done when:** `pnpm exec vitest run test/onboarding-domain-policies.test.ts test/onboarding-domain-facts.test.ts test/onboarding-domain-normalize.test.ts test/onboarding-domain-grounding.test.ts` passes · `npx eslint src/modules/onboarding/domain` clean

### S6. Onboarding application service — package: server · depends on: S5 · stream: W2
- **Covers:** AC3, AC4, AC20, AC21, AC26 (+ NFR1, NFR2, NFR4, NFR5, NFR9, E9, E13, E17, E18, E20)
- **Files:** `server/src/modules/onboarding/application/onboarding.service.ts` (new), `server/test/onboarding-service.test.ts` (new)
- **Change:** `OnboardingService(deps: { repo, index, models, facts, model, log(line: GenerationLogLine), logError(event, err), now?, timeoutMs? })`.
  - **`view(ws, repoId)`:** Throws `RepoNotFound`. Otherwise reads index snapshot, busy (`now - BUSY_WINDOW_MS`), the model provider and its key, the generation row and the tour, and returns a plain view model (`readiness`, `provider`, `latestSha`, `stale`, `generation` (`succeeded`/none → `idle`), `tour`). No `facts`/`model` calls.
  - **`startManual(ws, repoId)`:** Checks readiness and throws the matching error. Claims with `trigger 'manual'` and throws `OnboardingInProgress` if the claim fails. Calls `void this.execute(…).catch(logError)` and returns `view(…)`.
  - **`startAutomatic(repoId)`:** Uses `findRepoById`. Checks readiness and `autoRunAllowed`; if refused, logs an `outcome: 'skipped'` line with the reason and returns. Otherwise claims with `'auto'` and executes. It never throws.
  - **`execute`:** Wraps `produce()` in a deadline (`timeoutMs ?? GENERATION_TIMEOUT_MS`) → `GenerationFailed('timeout')`. `produce()` does the following:
    1. `facts.gather` at the index sha.
    2. One `model.generate` with the remaining time.
    3. `normalizeDraft`; if 0 usable sections → `no_usable_sections`.
    4. `groundSections`.

    On success it calls `completeGeneration` (CAS); on failure, `failGeneration(reason)` (CAS; unexpected errors → `internal_error`). It always emits one log line `{repoId, trigger, outcome: 'ok'|'partial'|'failed', reason?, model?, durationMs, sectionsGenerated, removedPaths, removedCommands}`.
  - **`reapInterrupted()`:** `failAllRunning('interrupted')`.
- **Skills to apply:** onion-architecture (application ring, narrow deps), typescript-expert
- **Rules that must hold:** C1, C7, C9, C11, C14
- **Tests:** `onboarding-service.test.ts` (in-memory fakes):
  - **Starts and guards:**
    - AC3: manual success saves a tour with 4 ok sections and the index sha / `filesIndexed` / partial.
    - AC4/E9: a second `startManual` while the fake model is blocked (await an "entered" promise) → `OnboardingInProgress`; `view` reports `running` and still returns the saved tour.
    - AC22/AC23/AC27: `startManual` throws the readiness errors and makes no claim.
    - AC26: `startAutomatic` starts once for an eligible repo. It skips with no key (E20), with 0 files (E3), and with an existing generation row or tour; a second event for the same repo does nothing.
  - **Outcomes:**
    - AC20: 2 usable sections → saved, outcome `partial`.
    - AC21: model error → tour unchanged, generation `failed` with its reason; `no_usable_sections` → same.
    - NFR1: `timeoutMs: 20` with a never-resolving model → `failed/timeout`, and a late resolve does not overwrite (CAS false).
    - E13: `reapInterrupted` turns `running` into `failed/interrupted`.
  - **Limits and logging:**
    - NFR2: the fake model is called exactly once per generation and never by `view`.
    - NFR4: `view` makes no `facts`/`model` calls.
    - NFR5: `models.resolve` gets the workspace and its provider is used.
    - NFR9: exactly one log line per finished generation with all fields.
- **Done when:** `pnpm exec vitest run test/onboarding-service.test.ts` passes · `npx eslint src/modules/onboarding/application` clean

### S7. Onboarding infrastructure + prompt — package: server · depends on: S3, S4, S6 · stream: W2
- **Covers:** AC3, AC5, AC17, AC18, AC21 (+ NFR1, NFR2, NFR3, NFR5, NFR6, UT1)
- **Files:** `server/src/modules/onboarding/infrastructure/onboarding.repository.ts`, `mappers.ts`, `facts-source.ts`, `tour-model.ts` (new); `server/src/prompts/onboarding.system.md` (changed); tests `server/test/onboarding-tour-model.test.ts`, `server/test/onboarding-facts-source.test.ts`, `server/test/onboarding-repository.it.test.ts` (new)
- **Change:**
  - **`DrizzleOnboardingRepository implements OnboardingRepository`:**
    - `claimGeneration` = the conditional upsert from §3.
    - `completeGeneration` = one `db.transaction`: CAS update of the generation to `succeeded` + upsert of the `onboarding` row; returns false when the CAS hits 0 rows.
    - `failGeneration` = CAS update.
    - `failAllRunning` = update all `running`.
    - `isRepoBusy` = `jobs` query (kinds `CLONE_JOB_KIND`, `INDEX_JOB_KIND`, `REFRESH_JOB_KIND`, `RESYNC_JOB_KIND` from `_shared/job-kinds.js`; status `queued|running`; `payload->>'repoId'`; `scheduled_at > since`).
    - `findRepo` is workspace-scoped; `cloned = clonePath !== null`.
  - **`mappers.ts`:** row ⇄ domain. A Zod schema parses the `json` column; on failure → `null` + caller logs.
  - **`GitRepoFactsSource implements RepoFactsSource`:** deps `{ git: () => GitClient, ranked(id, n), chains(id), repoMap(id) }`. Steps: `listFilesAt(ref, sha)`, then `selectFactFiles`, then `showFile(ref, sha, p, 200_000)` per file (skip `not_found`/`too_large`), then `redactSecretLines` + `truncateLines`. Returns `RepoFacts` incl. `tree` and a `sources` map.
  - **`LlmTourModel implements TourModel`:** deps `{ resolveModel, llmFor, countTokens }`. Loads `onboarding.system.md` via `loadPromptTemplate`. Builds the user message with every repo-derived item wrapped by `wrapUntrusted` after neutralising closing tags (C15). Applies `fitFactsToBudget(..., TOKEN_TARGET)`, then asserts `countTokens(system + user) ≤ TOKEN_LIMIT`. Calls `completeStructured({ schema: TourDraftSchema (loose, §4), schemaName: 'OnboardingTourDraft', temperature: 0, maxRetries: 0, timeoutMs })` raced with a timer. Maps errors like `conventions/infrastructure/extraction-model.ts reasonFor` (`config_error` → `no_credentials`, zod/json → `unreadable_answer`, timer → `timeout`, else `model_unavailable`).
  - **Prompt (rewritten):** keep the SECURITY and grounding paragraphs. Describe the JSON shape of the 4 keys with the ranges from §3: commands copied verbatim from one provided file with `source` = that file's path; paths only from provided facts; no HTML, no links; English. Drop the old section set and the mermaid rules (P1).
- **Skills to apply:** onion-architecture (references/drizzle.md, references/zod.md), drizzle-orm-patterns, zod, typescript-expert
- **Rules that must hold:** C1, C10, C11, C12, C14, C15, C18
- **Tests:**
  - **`onboarding-tour-model.test.ts`** (MockLLMProvider):
    - NFR2: one `completeStructured` call with `maxRetries: 0`.
    - NFR1: a hanging provider → `timeout` within the injected `timeoutMs`.
    - Reason mapping for config/zod/other errors.
    - NFR3: a facts set with 12 000 paths and a 3 MB README, counted with the real `TiktokenTokenizer`, stays ≤ 60 000.
    - UT1: the user message holds repo text only inside `<untrusted` blocks, and an embedded `</UNTRUSTED >` is neutralised.
  - **`onboarding-facts-source.test.ts`** (MockGitClient with `treeFiles`/`showFiles`):
    - Reads only selected files at the given sha.
    - NFR6: never asks for `.env`; secret lines are absent from `sources`.
    - Missing files are skipped.
  - **`onboarding-repository.it.test.ts`:**
    - AC4/E9: two concurrent claims → exactly one true.
    - AC3: complete stores the tour + `succeeded`, and a second complete with an old `startedAt` → false.
    - AC21: fail leaves the tour unchanged.
    - E13: `failAllRunning` count.
    - AC22: `isRepoBusy` is true for a fresh `repo-intel-index` running job, false for one older than the window or for another repo.
    - E21: deleting the repo cascades both rows.
- **Done when:** `pnpm exec vitest run test/onboarding-tour-model.test.ts test/onboarding-facts-source.test.ts` passes · `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run test/onboarding-repository.it.test.ts` passes · `npx eslint src/modules/onboarding/infrastructure` clean

### S8. HTTP routes, module factory, registration, error codes — package: server · depends on: S7 · stream: W2
- **Covers:** AC2, AC3, AC4, AC21, AC22, AC23, AC24, AC27, AC28 (+ NFR4, E9, E17)
- **Files:** `server/src/modules/onboarding/http/schemas.ts`, `presenter.ts`, `routes.ts`, `server/src/modules/onboarding/index.ts` (new); `server/src/modules/index.ts` (changed: `onboarding` entry); `server/src/platform/errors.ts` (changed: `onboarding_repo_not_ready: 409`, `onboarding_nothing_to_tour: 409`, `onboarding_no_api_key: 409`, `onboarding_in_progress: 409`); `server/test/onboarding-routes.it.test.ts` (new)
- **Change:**
  - **`schemas.ts`:** `RepoParams {repoId: uuid}`; responses `OnboardingView`.
  - **`routes.ts`:** `GET /repos/:repoId/onboarding` → `service.view` → presenter. `POST /repos/:repoId/onboarding/generate` (no body schema) → `service.startManual` → `reply.code(202)` → presenter.
  - **`presenter.ts`:** domain → snake_case `OnboardingView` (ISO dates).
  - **`index.ts` factory:** wires the deps listed below, then:
    1. `try { const n = await service.reapInterrupted(); if (n) app.log.info(...) } catch (err) { app.log.warn(...) }`
    2. `c.indexEvents.onFirstIndexCompleted((e) => service.startAutomatic(e.repoId))`
    3. Registers the routes with `context: (req) => getContext(c, req)`.

    Deps it builds:
    - `new DrizzleOnboardingRepository(c.db)`
    - `index: { state: (id) => c.repoIntel.getIndexState(id) mapped to IndexSnapshot }`
    - `models: { resolve: (ws) => c.featureModel(ws, 'onboarding'), hasKey: (p) => c.hasLlmKey(p) }`
    - `new GitRepoFactsSource({ git: () => c.git, ranked: (id, n) => c.repoIntel.getTopFilesByRank(id, n), chains: (id) => c.repoIntel.getCriticalPaths(id), repoMap: (id) => c.repoIntel.getRepoMap(id) })`
    - `new LlmTourModel({ resolveModel, llmFor: (p) => c.llm(p), countTokens: (t) => c.tokenizer.count(t) })`
    - `log` / `logError` from `app.log`
- **Skills to apply:** fastify-best-practices, onion-architecture (references/fastify.md, references/composition-root.md), zod, typescript-expert
- **Rules that must hold:** C1, C7, C8, C9, C21
- **Tests:** `onboarding-routes.it.test.ts` (app with MockLLMProvider/MockGitClient, seeded repo + index-state row):
  - AC2: GET returns `tour: null`, `generation.status: 'idle'`, `readiness: 'ready'`.
  - AC3/AC28: POST → 202 `running`; polling GET until `idle` shows the saved tour with 5-section data (4 keys).
  - E9: a second POST while running → 409 `onboarding_in_progress`.
  - AC22: repo without clone → GET `not_ready`, POST 409 `onboarding_repo_not_ready`.
  - AC23: `files_indexed 0` → `nothing_to_tour` + 409.
  - AC27: no key → `no_api_key` with `provider` + 409.
  - AC24: index sha changed after generation → `stale: true`.
  - AC21: failing LLM → `generation.failure` set, earlier tour still present.
  - 404 for another workspace's repo id; 422 for a non-uuid.
- **Done when:** `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run test/onboarding-routes.it.test.ts` passes · `pnpm exec vitest run test/architecture.test.ts` passes (W2 is the only stream touching `server/src`) · `npx eslint src/modules/onboarding src/modules/index.ts src/platform/errors.ts` clean

### S9. repo-intel emits `FirstIndexCompleted` — package: server · depends on: S2, S8 · stream: W2
- **Covers:** AC26 (+ E10, E21, E22)
- **Files:** `server/src/modules/repo-intel/deps.ts` (changed: optional `indexEvents?: Pick<IndexEvents, 'emitFirstIndexCompleted'>`), `server/src/modules/repo-intel/indexing.ts` (changed: export pure `isFirstCompletedIndex(before: IndexState | null, after: IndexState | null): boolean`), `server/src/modules/repo-intel/service.ts` (changed: `registerIndexJobHandlers` wraps the three runners: read `repository.tryGetIndexState` before and after, emit when `isFirstCompletedIndex`), `server/src/platform/container.ts` (changed: pass `indexEvents: this.indexEvents` into `RepoIntelService` deps), `server/test/repo-intel-first-index.test.ts` (new)
- **Skills to apply:** onion-architecture, typescript-expert
- **Rules that must hold:** C1, C7 (emit never throws into the job), C11
- **Tests:** `repo-intel-first-index.test.ts`:
  - **`isFirstCompletedIndex`:**
    - null → full with sha: true.
    - `no_clone` degraded row with sha `''` → partial with sha: true.
    - full → full (sync, E10): false.
    - Docs-only first index (partial, 0 files, sha set): true, and the later index with files is false (E22).
    - failed / empty sha: false.
  - **Handler wrapper** (fake repository + recording `indexEvents`):
    - Emits exactly once across INDEX then REFRESH for a new repo (AC26).
    - Emits nothing when `indexEvents` is absent.
- **Done when:** `pnpm exec vitest run test/repo-intel-first-index.test.ts test/repo-intel-facade-degraded.test.ts test/architecture.test.ts` passes · `npx eslint src/modules/repo-intel src/platform/container.ts` clean

### S10. Client data layer: hook, GitHub tree URL, relative time — package: client · depends on: S1 (W1 done) · stream: W3
- **Covers:** AC3, AC4, AC5, AC11, AC28
- **Files:**
  - `client/src/lib/hooks/onboarding.ts` (new, `"use client"`): `onboardingQueries.view(repoId)` = `queryOptions({ queryKey: ["onboarding", repoId], queryFn: () => api.get<OnboardingView>(…), refetchInterval: (q) => onboardingRefetchMs(q.state.data), refetchIntervalInBackground: false })`; exported pure `onboardingRefetchMs(view?: OnboardingView): number` (§3); `useOnboardingTour(repoId)`; `useGenerateOnboarding(repoId)` (POST, `onSuccess: setQueryData`, `onError: invalidateQueries`)
  - `client/src/lib/hooks/onboarding.test.tsx` (new)
  - `client/src/lib/github-urls.ts` (changed): `githubTreeUrl(repoFullName, sha, dir)` → `https://github.com/{o}/{r}/tree/{sha}/{encPath(dir)}`
  - `client/src/lib/github-urls.test.ts` (new)
  - `client/src/lib/relative-time.ts` (new, P5): `agoParts(iso, now)` moved from `scanAgo`
  - `client/src/lib/relative-time.test.ts` (new)
  - `client/src/app/repos/[repoId]/conventions/_components/ConventionsView/helpers.ts` (changed): `export { agoParts as scanAgo } from "@/lib/relative-time";`, the local function removed
- **Skills to apply:** frontend-ui-architecture (references/data-and-logic.md), react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C3, C5, C19
- **Tests:**
  - **`onboarding.test.tsx`:**
    - `onboardingRefetchMs`: running → 2000, `not_ready` → 2000, idle ready → 5000, undefined → 2000.
    - AC3/AC28: `useGenerateOnboarding` writes the 202 view into the `["onboarding", id]` cache (fetch mocked).
  - **`github-urls.test.ts`:** AC11 blob URL at sha and tree URL with encoded segments.
  - **`relative-time.test.ts`:** now / minutes / hours / days.
  - Existing conventions tests still pass.
- **Done when:** `npx -y pnpm@10 vitest run src/lib/hooks/onboarding.test.tsx src/lib/github-urls.test.ts src/lib/relative-time.test.ts "src/app/repos/[repoId]/conventions"` passes · `npx eslint src/lib/hooks/onboarding.ts src/lib/github-urls.ts src/lib/relative-time.ts "src/app/repos/[repoId]/conventions/_components/ConventionsView/helpers.ts"` clean

### S11. Sidebar item and active state — package: client · depends on: — · stream: W3
- **Covers:** AC1 (+ E14)
- **Files:** `client/src/vendor/ui/nav.ts` (changed, **vendored change: note it in the PR**): insert `{ key: "onboarding-tour", label: "Onboarding Tour", icon: "Workflow", href: "/repos/:repoId/onboarding" }` between `pulls` and `context`. `client/src/components/app-shell/helpers.ts` (changed): replace line 29 with `if (/^\/repos\/[^/]+\/onboarding(\/|$)/.test(pathname)) return "onboarding-tour";`. `client/src/components/app-shell/nav.test.ts` (changed).
- **Skills to apply:** frontend-ui-architecture, react-testing-library, typescript-expert
- **Rules that must hold:** C6
- **Tests:** `nav.test.ts`:
  - AC1: WORKSPACE order is `pulls, onboarding-tour, context`; `resolveHref` gives `/repos/<id>/onboarding`.
  - `activeKeyFor("/repos/r1/onboarding")` → `"onboarding-tour"`.
  - E14: `activeKeyFor("/onboarding")` → `""`.
  - `/repos/r1/context` still → `"context"`.
- **Done when:** `npx -y pnpm@10 vitest run src/components/app-shell/nav.test.ts` passes · `npx eslint src/components/app-shell src/vendor/ui/nav.ts` clean

### S12. Tour strings — package: client · depends on: — · stream: W3 (before S13–S15 so their tests can load the keys)
- **Covers:** AC2, AC5, AC12, AC16, AC19, AC20, AC21, AC22, AC23, AC24, AC27 (+ AC4, AC8, AC13)
- **Files:** `client/messages/en/onboarding.json` (changed; `addRepo.*` untouched)
- **Change:** keep `title`, `regenerate`, `regenerating`, `loadError.title`, `generate.title`, `generate.cta`, `generate.generating`. Rewrite or add:
  - **Header and empty state:**
    - `generate.body`: "DevDigest writes a five-section tour of this repository: Architecture overview, Critical paths, How to run locally, Guided reading path and First tasks."
    - `headingPrefix` "Onboarding for "
    - `subtitle` "Generated from index of {count, number} files · last refreshed {ago}"
    - `partialSuffix` " · partial index"
    - `ago.{now,minutes,hours,days}`
  - **Page navigation and sections:**
    - `onThisPage` "On this page"
    - `sections.{architecture,criticalPaths,runLocally,readingPath,firstTasks}`
    - `toggleSection` "Collapse or expand {section}"
  - **Section content:**
    - `diagramUnavailable` "Diagram not available for this tour."
    - `diagramAlt` "Components: {components}. Connections: {connections}."
    - `open` "Open"
    - `copy` "Copy command {n}"
    - `copied` "Copied"
    - `runHint` "Commands are copied from the repository. Check them before you run them."
    - `sourceFile` "from {path}"
    - `empty.runLocally` "No run instructions found in this repository."
    - `empty.other` "Not enough information in this repository for this section."
    - `sectionFailed` "This section could not be generated. Try Regenerate."
    - `firstTasks.{run,test,read,pr}` with the four exact AC16 sentences
  - **Notices and errors:**
    - `notReady` "Repository is not ready yet"
    - `nothingToTour` "Nothing to tour: no source files were indexed in this repository."
    - `noApiKey` "Add an API key for {provider} in Settings to generate the tour." + `noApiKeyLink` "Settings → API Keys"
    - `providers.{openai,anthropic,openrouter}`
    - `changed` "This repository has changed since the tour was generated."
    - `generationError` "Couldn’t generate the onboarding tour: {reason}"
    - `tryAgain` "Try again"
    - `errors.{timeout,no_credentials,model_unavailable,unreadable_answer,no_usable_sections,interrupted,internal_error}`

  Remove the now-unused `sections`/`sectionCount`/`unknownError` keys only after grepping `client/src` for them (client INSIGHTS 2026-12-04).
- **Skills to apply:** — (content file)
- **Rules that must hold:** C4, C20
- **Tests:** proven by the S13–S15 component tests, which import this file.
- **Done when:** `jq -e '.firstTasks.run and .errors.interrupted and .addRepo.submit' client/messages/en/onboarding.json` (from repo root) succeeds

### S13. Diagram: MermaidDiagram fallback + ArchitectureSection — package: client · depends on: S12 · stream: W3
- **Covers:** AC8, AC17 (diagram/paragraph display) (+ NFR8, UT2, E12)
- **Files:**
  - `client/src/components/mermaid-diagram/MermaidDiagram.tsx` (changed): optional `fallback?: React.ReactNode` rendered when invalid (default `null`, so existing behaviour is kept); optional `describedBy?: string` → container `role="img"` + `aria-describedby`
  - `client/src/components/mermaid-diagram/MermaidDiagram.test.tsx` (new)
  - `client/src/app/repos/[repoId]/onboarding/_components/ArchitectureSection/ArchitectureSection.tsx`, `helpers.ts`, `helpers.test.ts`, `ArchitectureSection.test.tsx`, `styles.ts`, `index.ts` (new)
- **Change:**
  - **`helpers.ts`:**
    - `buildMermaid(diagram): string` produces `flowchart LR`, nodes `c0["…"]`, edges `c0 --> c1`.
    - Labels are escaped (`"`→`#quot;`, `<`→`#lt;`, `>`→`#gt;`, newlines → space); a grounded `path` is shown as the label when present.
    - The output never contains `click`, `href` or `call`.
    - `diagramText(diagram): {components: string; connections: string}`.
  - **Component:** paragraphs through `Markdown` from `@devdigest/ui` (inline code = path style). The diagram goes in `<MermaidDiagram chart={buildMermaid(d)} fallback={<p>{t("diagramUnavailable")}</p>} describedBy={id}/>` with a visually hidden `<p id>` holding `t("diagramAlt", diagramText(d))`. If the diagram is null → the `diagramUnavailable` text. Takes `t`-translated strings from its caller or calls `useTranslations("onboarding")` (route-local component).
- **Skills to apply:** frontend-ui-architecture (references/components.md), react-best-practices, next-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C3, C4, C23, C24
- **Tests:**
  - **`helpers.test.ts`:**
    - UT2: a label `a" --> x; click c0 call x()` stays one quoted label, and there is no `click` line.
    - Nodes and edges map 1:1.
    - NFR8: the text lists all components and `a → b` connections.
  - **`ArchitectureSection.test.tsx`** (mock `@/components/mermaid-diagram`):
    - AC8: paragraphs render, with a `<code>` for a path.
    - E12: diagram null → "Diagram not available for this tour.".
    - NFR8: the hidden description is present.
    - UT2: a `<script>` in a paragraph renders as text, with no script element.
  - **`MermaidDiagram.test.tsx`:** AC8 fallback renders for non-mermaid input without importing mermaid.
- **Done when:** `npx -y pnpm@10 vitest run src/components/mermaid-diagram "src/app/repos/[repoId]/onboarding/_components/ArchitectureSection"` passes · `npx eslint src/components/mermaid-diagram "src/app/repos/[repoId]/onboarding/_components/ArchitectureSection"` clean

### S14. Tour building blocks: card, contents, lists, commands, first tasks — package: client · depends on: S10, S12 · stream: W3
- **Covers:** AC6, AC7, AC10, AC11, AC12, AC13, AC15, AC16, AC19, AC20 (+ NFR7, UT3, UT4, E11, E16)
- **Files** (all under `client/src/app/repos/[repoId]/onboarding/_components/`, new; each folder with `index.ts` named re-exports and `styles.ts`):
  - `TourCard/TourCard.tsx` + `TourCard.test.tsx`: `<section id aria-labelledby>`, header `<button aria-expanded aria-controls>` with icon + title, body `hidden` when collapsed, `failed` prop → `t("sectionFailed")`; expanded by default
  - `OnThisPage/OnThisPage.tsx` + `hooks/useActiveSection.ts` + `OnThisPage.test.tsx`: buttons per section → `document.getElementById(id)?.scrollIntoView({behavior:"smooth"})` + focus the heading, `aria-current="true"` on the active one. The hook uses IntersectionObserver over the section ids (falls back to the first id when undefined).
  - `FileListSection/FileListSection.tsx` + `helpers.ts` (`openUrl(item, repoFullName, sha)`) + `FileListSection.test.tsx`: rows (mono path, reason; `numbered` variant for the reading path), Open `<button>` → `window.open(url, "_blank", "noopener,noreferrer")`, `[]` → `t("empty.other")`
  - `RunLocallySection/RunLocallySection.tsx` + `hooks/useCopyFeedback.ts` + `RunLocallySection.test.tsx`: hint, numbered rows `<code>{command}</code>`, source path, copy `<button aria-label={t("copy",{n})}>` → `navigator.clipboard.writeText(item.command)`, label `t("copied")` for 2000 ms, `[]` → `t("empty.runLocally")`
  - `FirstTasksSection/FirstTasksSection.tsx` + `FirstTasksSection.test.tsx`: `<ol>` of the 4 `firstTasks.*` strings
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C3, C4, C5, C19, C23
- **Tests:**
  - **TourCard:** AC7 open by default; Enter and Space on the header toggle `aria-expanded` and hide the body (NFR7); AC20 `failed` shows "This section could not be generated. Try Regenerate.".
  - **OnThisPage:** AC6 lists the 5 titles in order; activating one calls `scrollIntoView` on that section; stubbed IntersectionObserver entries move `aria-current`.
  - **FileListSection:**
    - AC10/AC15: rows show path + reason; the reading path is numbered 1…n.
    - AC11/E11: Open on a file calls `window.open` with `…/blob/<sha>/<path>`; on a dir, with `…/tree/<sha>/<path>`.
    - UT4: rows only come from server-grounded items; there is no Open without an item.
    - AC19: `[]` → "Not enough information in this repository for this section.".
  - **RunLocallySection** (fake timers):
    - AC12/UT3/E16: shows the hint, numbers and source, with the command text verbatim.
    - AC13: copy writes exactly `item.command` (no number); shows "Copied", which reverts after 2000 ms.
    - AC19: `[]` → "No run instructions found in this repository.".
  - **FirstTasksSection:** AC16 exactly the 4 sentences in order.
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/onboarding/_components/TourCard" "src/app/repos/[repoId]/onboarding/_components/OnThisPage" "src/app/repos/[repoId]/onboarding/_components/FileListSection" "src/app/repos/[repoId]/onboarding/_components/RunLocallySection" "src/app/repos/[repoId]/onboarding/_components/FirstTasksSection"` passes · `npx eslint "src/app/repos/[repoId]/onboarding/_components"` clean

### S15. Page and view: states, header, notices, composition — package: client · depends on: S10, S11, S13, S14 · stream: W3
- **Covers:** AC2, AC3, AC4, AC5, AC21, AC22, AC23, AC24, AC27, AC28 (+ NFR4, NFR7, E1, E2, E17, E18, E19, E20)
- **Files:**
  - `client/src/app/repos/[repoId]/onboarding/page.tsx` (new, thin: renders `<OnboardingTourView />`)
  - `client/src/app/repos/[repoId]/onboarding/constants.ts` (new): `TOUR_SECTIONS` = ordered `[{key:"architecture", id:"architecture", icon:"Boxes"}, {key:"criticalPaths", id:"critical-paths", icon:"Activity"}, {key:"runLocally", id:"run-locally", icon:"Command"}, {key:"readingPath", id:"reading-path", icon:"ListChecks"}, {key:"firstTasks", id:"first-tasks", icon:"CheckCircle"}]`; `KNOWN_FAILURES` (C20)
  - `_components/OnboardingTourView/OnboardingTourView.tsx`, `helpers.ts`, `helpers.test.ts`, `OnboardingTourView.test.tsx`, `styles.ts`, `index.ts` (new)
  - `_components/TourNotices/TourNotices.tsx`, `styles.ts`, `index.ts` (new): the not-ready / nothing / no-key messages (no-key with a `next/link` to `/settings/api-keys` via `t.rich`), the changed banner with Regenerate, the generation-error banner with Try again
- **Change:**
  - **`helpers.ts` (pure):**
    - `pageState(view)` → `{ showTour, notice: 'not_ready'|'nothing_to_tour'|'no_api_key'|null, empty }`. `not_ready` hides the tour (AC22); the other notices show above the tour or the empty state.
    - `primaryAction(view)` → `{ label: 'generate'|'generating'|'regenerate'|'regenerating', disabled }`; disabled when running or readiness ≠ ready.
    - `subtitleOf(tour, now)`, `failureKey(reason)`.
  - **View:**
    - `AppShell crumb=[{label: full_name, mono:true}, {label: tShell("nav.onboarding-tour")}]`.
    - Header: `h1` = `headingPrefix` + mono repo name, subtitle, primary action button.
    - Without a tour: empty panel (`generate.title`/`generate.body` + the same action). With a tour: a two-column layout (OnThisPage | cards in `TOUR_SECTIONS` order). Failed sections pass `failed` to `TourCard`.
    - Uses `useOnboardingTour` / `useGenerateOnboarding`, plus `useRepoNotFound` and `RepoNotFound` like ConventionsView.
- **Skills to apply:** frontend-ui-architecture, next-best-practices, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C3, C4, C5, C19, C20, C22
- **Tests:**
  - **`helpers.test.ts`:**
    - Every readiness × generation × tour combination maps to the expected `pageState`/`primaryAction`: AC2, AC4 (`generating` with no tour / `regenerating` with a tour), AC22, AC23, AC27.
    - AC5: subtitle with and without the partial suffix.
    - AC21: an unknown failure maps to `internal_error`.
  - **`OnboardingTourView.test.tsx`** (fetch mocked, QueryClient, messages):
    - **Empty and generating:**
      - AC2/E1: title, the five-section sentence and an enabled button.
      - AC3: clicking it POSTs to `/repos/<id>/onboarding/generate`.
      - AC4/E19: a running view shows a disabled "Generating…"; with a tour, a disabled "Regenerating…" and the tour stays visible.
    - **Tour:**
      - AC5: breadcrumb, "Onboarding for <name>", "Generated from index of 12,450 files · last refreshed 2h ago · partial index".
      - AC24: a stale view shows the changed banner with a Regenerate button.
    - **Errors and notices:**
      - AC21/E18: a failed generation shows "Couldn’t generate the onboarding tour: …" + Try again, and the saved tour stays visible.
      - AC22/E2: `not_ready` shows "Repository is not ready yet" and no tour, with the button disabled.
      - AC23: "Nothing to tour…" with the button disabled.
      - AC27/E20: "Add an API key for OpenRouter in Settings…" with a link to `/settings/api-keys` and the button disabled.
    - **Live update:** AC28: the first response is running and the refetched one has a tour → the tour appears without remount (fake timers, `notifyManager` per C19).
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/onboarding"` passes · `npx eslint "src/app/repos/[repoId]/onboarding"` clean

### Contracts & migrations
- `server/src/vendor/shared/contracts/onboarding.ts`, `contracts/knowledge.ts`, `index.ts` (S1) and `adapters.ts` (S3) → both `vendor/shared` copies byte-identical; `./scripts/check-contracts.sh` at the join point.
- `server/src/db/migrations/0019_*.sql` (S4): pure-add migration (3 columns on `onboarding`, new `onboarding_generations`) → `pnpm db:generate`, then `pnpm db:migrate` on the dev DB (never `docker compose down -v`).

### Verification
Runs once at the join point (after W1, W2, W3 are DONE), in this order.
| Package | Commands (in this order) |
|---------|--------------------------|
| repo root | `./scripts/check-contracts.sh` |
| server | `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` (includes `test/architecture.test.ts` and `conventions-domain-filters.test.ts`) · `npx eslint .` · `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run .it.test` (DB code changed) |
| client | `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .` |
| manual (optional, dev stack `./scripts/dev.sh`) | `pnpm db:migrate`; open `/repos/<id>/onboarding`. Check: the mermaid diagram renders (jsdom can't, root INSIGHTS 2026-11-25); Tab order and focus rings (NFR7); a saved tour loads in under 2 s (NFR4); a newly added repo shows "Generating…" after its first index (AC26). Never click the GitHub Open button while recording a demo (root INSIGHTS 2026-12-01). |

### AC coverage
| AC | Steps | Test that proves it (file › case) |
|----|-------|-----------------------------------|
| AC1 | S11 | `client/src/components/app-shell/nav.test.ts` › WORKSPACE order + `activeKeyFor` onboarding / `/onboarding` |
| AC2 | S8, S12, S15 | `OnboardingTourView.test.tsx` › empty state; `onboarding-routes.it.test.ts` › GET idle with no tour |
| AC3 | S1, S4, S6, S7, S8, S10, S15 | `onboarding-service.test.ts` › manual success saves tour; `onboarding-routes.it.test.ts` › POST 202 then saved tour; `OnboardingTourView.test.tsx` › Generate POSTs |
| AC4 | S6, S8, S10, S15 | `onboarding-service.test.ts` › second start → in progress, view running keeps tour; `OnboardingTourView.test.tsx` › Generating…/Regenerating… disabled |
| AC5 | S1, S4, S7, S10, S15 | `OnboardingTourView.test.tsx` › breadcrumb, title, subtitle with partial suffix; `OnboardingTourView/helpers.test.ts` › `subtitleOf` |
| ~~AC9~~ | removed in spec | — |
| AC6 | S14 | `OnThisPage.test.tsx` › five titles, scrollIntoView, aria-current from observer |
| AC7 | S14 | `TourCard.test.tsx` › open by default, toggle |
| AC8 | S5, S7, S13 | `onboarding-domain-normalize.test.ts` › diagram 3–12 rules; `ArchitectureSection.test.tsx` › paragraphs + diagram unavailable |
| AC10 | S5, S14 | `onboarding-domain-grounding.test.ts` › bounds 9→8, 2→[]; `FileListSection.test.tsx` › rows with reason + Open |
| AC11 | S10, S14 | `FileListSection.test.tsx` › Open blob/tree URL at sha in new tab; `github-urls.test.ts` |
| ~~AC14~~ | removed in spec | — |
| AC12 | S5, S12, S14 | `RunLocallySection.test.tsx` › hint, numbers, source file |
| AC13 | S14 | `RunLocallySection.test.tsx` › clipboard gets exact command, Copied for 2 s |
| AC15 | S5, S14 | `FileListSection.test.tsx` › numbered reading path with why + Open; `onboarding-domain-grounding.test.ts` › bounds |
| AC16 | S12, S14 | `FirstTasksSection.test.tsx` › exactly four sentences in order |
| AC17 | S3, S5, S7, S13 | `onboarding-domain-grounding.test.ts` › unknown path removed / unwrapped, dir kept, pattern kept; `git-list-files-at.test.ts` |
| AC18 | S5, S7 | `onboarding-domain-grounding.test.ts` › command not in source removed, unread source removed |
| AC19 | S5, S12, S14 | `FileListSection.test.tsx` › "Not enough information…"; `RunLocallySection.test.tsx` › "No run instructions found…" |
| AC20 | S5, S6, S14 | `onboarding-service.test.ts` › 2 usable sections saved as partial; `TourCard.test.tsx` › failed text |
| ~~AC25~~ | removed in spec | — |
| AC21 | S4, S6, S7, S8, S15 | `onboarding-service.test.ts` › model error / no usable / timeout keep tour; `OnboardingTourView.test.tsx` › error banner + Try again |
| AC22 | S2, S5, S7, S8, S15 | `onboarding-domain-policies.test.ts` › not_ready cases; `onboarding-repository.it.test.ts` › isRepoBusy window; `OnboardingTourView.test.tsx` › not ready |
| AC23 | S5, S8, S15 | `onboarding-domain-policies.test.ts` › nothing_to_tour; `onboarding-routes.it.test.ts` › 409 `onboarding_nothing_to_tour` |
| AC24 | S5, S8, S15 | `onboarding-domain-policies.test.ts` › isStale; `OnboardingTourView.test.tsx` › changed banner |
| AC26 | S2, S5, S6, S9 | `repo-intel-first-index.test.ts` › emits once for a new repo; `onboarding-service.test.ts` › startAutomatic eligibility + skip cases |
| AC27 | S2, S5, S8, S15 | `onboarding-routes.it.test.ts` › no key → `no_api_key` + 409; `OnboardingTourView.test.tsx` › message with Settings link |
| AC28 | S8, S10, S15 | `OnboardingTourView.test.tsx` › running → tour appears after refetch; `onboarding.test.tsx` › refetch interval |

| NFR / UT | Steps | Test that proves it |
|----------|-------|---------------------|
| NFR1 | S6, S7 | `onboarding-service.test.ts` › timeout + late result discarded; `onboarding-tour-model.test.ts` › hanging provider |
| NFR2 | S6, S7 | `onboarding-tour-model.test.ts` › one call, `maxRetries: 0`; `onboarding-service.test.ts` › one model call, none on view |
| NFR3 | S5, S7 | `onboarding-domain-facts.test.ts` › budget fit; `onboarding-tour-model.test.ts` › ≤ 60 000 with real tokenizer |
| NFR4 | S6, S8, S15 | `onboarding-service.test.ts` › view makes no facts/model calls; manual browser check |
| NFR5 | S6, S8 | `onboarding-service.test.ts` › resolve('onboarding') provider used |
| NFR6 | S2, S5, S7 | `onboarding-domain-facts.test.ts` › sensitive paths, redaction; `onboarding-facts-source.test.ts` › never reads `.env` |
| NFR7 | S14, S15 | `TourCard.test.tsx` › Enter/Space toggle; `FileListSection.test.tsx`/`RunLocallySection.test.tsx` › buttons; manual focus check |
| NFR8 | S13 | `ArchitectureSection/helpers.test.ts` › text alternative; `ArchitectureSection.test.tsx` › described-by text |
| NFR9 | S6 | `onboarding-service.test.ts` › one log line with all fields |
| UT1 | S5, S7 | `onboarding-tour-model.test.ts` › untrusted blocks, neutralised closing tag; `onboarding-domain-grounding.test.ts` › injected fake path dropped |
| UT2 | S5, S13 | `onboarding-domain-normalize.test.ts` › links/images to text; `ArchitectureSection/helpers.test.ts` › no click; `ArchitectureSection.test.tsx` › script inert |
| UT3 | S5, S14 | `RunLocallySection.test.tsx` › verbatim with source + hint |
| UT4 | S3, S5, S14 | `onboarding-domain-grounding.test.ts` › `../`, absolute, URL rejected; `FileListSection.test.tsx` › Open only on grounded items |

## 6. Execution mode
**Multi-agent** (user answer, 2026-12-04, Q1).

Why multi-agent: size L across two independent packages. After the contract step, the server work (W2) and the client work (W3) share no files. One implementer per package also keeps each context small (root INSIGHTS 2026-12-04, implementer cost).

| Stream | Steps | Agent | Packages / files owned | Depends on | Runs in parallel with |
|--------|-------|-------|------------------------|------------|-----------------------|
| W1 | S1 | implementer | `server/src/vendor/shared/contracts/**`, `server/src/vendor/shared/index.ts`, `client/src/vendor/shared/contracts/**`, `client/src/vendor/shared/index.ts`, `server/test/contracts.test.ts` | — | — (first) |
| W2 | S2–S9 | implementer | `server/src/**` except W1's files (incl. both `vendor/shared/adapters.ts` copies, `platform/container.ts`, `modules/index.ts`, `platform/errors.ts`, `db/**`, `prompts/onboarding.system.md`), `server/test/**` except `contracts.test.ts` | W1 | W3 |
| W3 | S10–S15 | implementer | `client/src/**` except `client/src/vendor/shared/**` (incl. `client/src/vendor/ui/nav.ts`, `components/app-shell/**`, `components/mermaid-diagram/**`, conventions `ConventionsView/helpers.ts`), `client/messages/en/onboarding.json` | W1 | W2 |

Join point: after ALL streams report DONE, the full Verification table runs once, here and nowhere earlier. Then plan-verifier and architecture-reviewer run in parallel (read-only). test-writer gap-fill runs only after the join point.

If the user picks **single-agent**: one implementer runs S1–S15 in order, every step's stream becomes W1, and the Verification table runs at the end.

## 7. Risks & open points
- ~~**Q1**~~ resolved 2026-12-04: multi-agent. Execution mode was: A) multi-agent W1 → (W2 ∥ W3) B) single-agent S1–S15. Recommended A, because the two packages are independent after S1 and smaller per-package contexts cut cost. The main session asks the user, then sets `Execution:` and `Status: ready`.
- ~~**Q2**~~ resolved 2026-12-04: polling. Live updates (P2): A) polling (2 s / 5 s) B) SSE per repo. Recommended A: no new bus or route, and it covers tabs opened before an auto-run. Not blocking; A is planned.
- ~~**Q3**~~ resolved 2026-12-04: listFilesAt. Path checks (P3): A) add `GitClient.listFilesAt` (patterns supported, layout facts for the prompt) B) per-path `entryKindsAt`, patterns shown as plain text. Recommended A. Not blocking; A is planned (S3).
- **R1** cl100k token counts can differ from the provider's tokenizer → 54 000 target (10% margin); the hard assert is at 60 000.
- **R2** The OpenAI SDK used by the providers retries failed HTTP requests at the transport level (`reviewer-core/src/llm/openrouter.ts:55` `maxRetries: opts.maxRetries ?? 2`). The plan reads NFR2 as "one answered completion". If a strict "one HTTP request" is wanted, a follow-up adds a per-request transport `maxRetries: 0` option to the provider port (vendored `adapters.ts` + 3 providers).
- **R3** Repos added before this feature that never completed an index will get one automatic run on their first successful index. No stored marker distinguishes them; accepted.
- **R4** JobRunner never reconciles `jobs` rows after a restart, so a stale `running` row could make a repo look busy. Bounded by the 15-minute window.
- **R5** The index only covers JS/TS files (`server/src/modules/repo-intel/pipeline/walk.ts:7`), so Python/Go/other repos get "Nothing to tour" (AC23 as written). Product limitation worth raising with spec-creator for a later spec; not a gap in this one.
- **R6** AC10/AC15 minimum vs AC17 grounding: 1–2 grounded items show the AC19 message (§3). Optional non-blocking tidy-up for spec-creator: let AC19 say "fewer than the minimum".
- **R7** `platform/prompts.ts` reads `src/prompts` (dev, tests) or `dist/prompts`; a production build must copy the prompt file (existing note in `platform/prompts.ts`).
- **R8** GitHub links at the tour's commit 404 if that commit is gone from GitHub (force-push), or need login for private repos; accepted (E11).
- **R9** Mermaid can't render under jsdom; pure builder tests + the manual browser check cover it (root INSIGHTS 2026-11-25).
- **R10** Polling cost: one DB-only GET per open tab every 5 s (2 s while running or not ready); no git or LLM work on GET.
- **R11** `/onboarding` (Add repository, `client/src/app/onboarding`) stays as is; the new regex keeps it from activating the tour item (E14). `e2e/specs/06-onboarding.flow.json` keeps covering that page.
- Not in this plan: requirements (spec-creator) · architecture and security review (separate agents) · README "API map" / client "UI route map" / repo-intel README updates (doc-writer after implementation) · an e2e browser flow for the tour (spec packages are client and server) · the dead `settings.json` sync strings · Share link, history, per-section regenerate, MCP tool (Non-goals).

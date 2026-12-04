# Project Context — implementation plan

Status: in progress (S1–S15 done; verified 2026-12-04 INCOMPLETE — only user-run checks left: NFR1 timing, Goal 5 live run, C21; Q1 resolved 2026-12-04: multi-agent) · Execution: multi-agent · Spec: docs/features/project-context/spec.md (Spec ID project-context, approved, last change 22903a6) · Size: L (3 packages, new server module + DB tables + git adapter method, reviewer-core prompt change, 1 new page + 2 editor tabs + trace UI) · Packages: server, reviewer-core, client · Branch: lab-04 (work stays on this branch) · Base commit: 22903a6 · Date: 2026-12-04

## 1. Plannability check
| ID | Requirement (short quote) | Verdict | Evidence / note |
|----|---------------------------|---------|-----------------|
| AC1 | list every `.md` under context roots, from the clone's checked-out branch, tree by folder | plannable | Clone at `<DEVDIGEST_CLONE_DIR>/<owner>/<name>` (`server/src/adapters/git/simple-git.ts` `clonePathFor`); fs walk like `modules/conventions/infrastructure/sample-source.ts` |
| AC2 | **Project Context** in sidebar WORKSPACE group | plannable | `client/src/vendor/ui/nav.ts` NAV (vendored change, client INSIGHTS 2026-11-26); `activeKeyFor` already maps `/context` (`components/app-shell/helpers.ts`) |
| AC3 | render Markdown preview, path as title | plannable | `Markdown` primitive in `client/src/vendor/ui/primitives/Markdown.tsx` (react-markdown, no rehype-raw) |
| AC4 | tokens + "Used by N agents · M skills" | plannable | counts from new attachment tables |
| AC5 | type = nearest parent folder `specs`/`docs`/`insights`, else `other` | plannable | pure domain policy |
| AC6 | empty state names roots, offers New / Upload / Edit roots | plannable | |
| AC7 | **Refresh** rescans within NFR1 | plannable | |
| AC8 | footer: doc count + last scan time | plannable | scan snapshot carries `scanned_at` |
| AC9 | view/edit roots as glob list per repo | plannable | new table `repo_context_roots` |
| AC10 | default `**/*.md`, hidden folders included, `.git/` and `node_modules/` always excluded | plannable | |
| AC11 | reject empty list / invalid glob, keep previous, say which | plannable | domain validation → `invalid_context_roots` with details |
| AC12 | create doc → write into working copy, no commit | plannable | see R1 (resync `reset --hard`) |
| AC13 | upload one or more `.md` into a folder, no commit | plannable | |
| AC14 | existing path → confirm "replace?" | plannable | 409 `context_doc_exists` → client confirm → resend with `overwrite: true` |
| AC15 | target not `.md` inside a root → refuse + reason | plannable | |
| AC16 | **uncommitted** badge + hint | plannable | doc path absent from the HEAD tree (`git ls-tree`) = uncommitted |
| AC17 | agent editor **Context** tab between Skills and Evals | plannable | `AgentEditor/constants.ts` TABS has only config, skills — Context goes after Skills (assumed, §3) |
| AC18 | save agent attachments per repo as ordered path list | plannable | root INSIGHTS 2026-12-04: key by (repo, item) |
| AC19 | attached first in saved order, then unattached by path, "N of M attached" | plannable | mirrors `SkillsTab/helpers.ts` `mergeRows` |
| AC20 | per-doc tokens + total (own + inherited) | plannable | |
| AC21 | inherited rows read-only "via <skill>", counted once | plannable | |
| AC22 | filter by path; reordering disabled while filtered | plannable | existing pattern in `SkillsTab.tsx` (`reorderable`) |
| AC23 | **Preview** without leaving the tab | plannable | Modal + Markdown |
| AC24 | fixed hint text on the tab | plannable | i18n |
| AC25 | skill editor Context tab, same behaviour as AC17–AC23 | plannable | `SkillPanel/constants.ts` PANEL_TABS |
| AC26 | skill hint + "N attached" | plannable | |
| AC27 | **Serializes as** preview under `## Project specifications` | plannable | pure client helper |
| AC28 | skill docs only to agents where the skill is enabled globally and on the link | plannable | `skillsRepo.listEnabledForAgent` already applies both flags (`run-agent.ts`) |
| AC29 | at run start read attached docs (own, then inherited in skill order, once) from PR head | plannable | `GitClient.showFile(repo, sha, path, maxBytes)` + `fetchPullHead` retry pattern from `modules/intent/infrastructure/source-reader.ts` |
| AC30 | missing at head / outside roots → skip, continue, record reason | plannable | |
| AC31 | full text in `## Project context`, each doc in delimiters naming its path, under injection guard | plannable | `reviewer-core/src/prompt.ts:135-163` (`specsBlock`); INJECTION_GUARD unchanged |
| AC32 | no docs → no `## Project context` block | plannable | current behaviour of `assemblePrompt` |
| AC33 | trace **Specs read** paths in prompt order or "none" | plannable | `RunTrace.specs_read` exists; `TraceBody.tsx` already renders it |
| AC34 | per-doc tokens + origin, total tokens | plannable | new optional `project_context` field in `RunTrace` |
| AC35 | Prompt assembly block "Project context — attached specs (untrusted)" with expand/fullscreen of exact text | plannable | `PromptBlock` already has expand + fullscreen; relabel `runs.trace.prompt.specs` |
| AC36 | skipped docs listed separately with reason | plannable | |
| AC37 | instruct the reviewer to name the doc path in a finding | plannable | trusted rule inside the `## Project context` section (like `SKILL_ATTRIBUTION_RULE`) |
| AC38 | clone missing/cloning/failed → no docs, "Repository is not ready yet", keep attachments | plannable | `repos.clone_path` is set only after a successful clone (`repos/domain/ports.ts` `recordClone`); plus `.git` existence check |
| AC39 | total > 20 000 → warning, no blocking | plannable | |
| NFR1 | ≤ 500 docs: tree with tokens in 2 s | plannable | token cache keyed by (path, size, mtime) |
| NFR2 | no extra LLM call | plannable | docs are prompt text only |
| NFR3 | tab token count = trace token count for same text | plannable | one function: `countTokens(renderProjectDoc({path,text}))` on the server for both |
| NFR4 | ≤ 20 docs: ≤ 500 ms reading | plannable | one `git ls-tree` + parallel `cat-file`; see R2 (network fetch of a missing PR head) |
| NFR5 | never read/list outside the clone | plannable | realpath containment, symlink rules, safe-path policy |
| NFR6 | upload > 1 MB refused naming the limit | plannable | client pre-check + server domain check |
| NFR7 | keyboard operable, badges not colour-only | plannable | Checkbox primitive (Space), Alt+↑/↓ on handle (existing SkillsTab pattern), badge text |
| NFR8 | live log line "Project context: N document(s), T tokens attached; K skipped" | plannable | `runLog.info` in run-agent |
| NFR9 | no docs → prompt byte-identical | plannable | `wrapUntrusted` untouched; new wrapper used only for docs |
| UT1 | doc text is data, cannot close the block; preview no scripts/raw HTML | plannable | new `wrapProjectDoc` escapes closing tags case-insensitively; Markdown primitive renders no raw HTML |
| UT2 | patterns/paths/symlinks resolving outside clone ignored | plannable | |
| UT3 | writes only `.md` inside a root, confirm overwrite, size limit | plannable | |

No spec changes needed.

## 2. Recommendations
| ID | Recommendation | ACs | Why | Impact / cost | Decision |
|----|----------------|-----|-----|---------------|----------|
| P1 | A small glob matcher in the module's domain (`**`, `*`, `?`, `[...]`, `{a,b}`) with validation, instead of adding `picomatch`/`minimatch` | AC9, AC10, AC11, AC15, AC30 | server has no glob dependency (`server/package.json`); Node 22 `path.matchesGlob` is experimental; pure code can be tested without mocks and gives AC11 a precise "which pattern / why" | ~120 lines + table test; no new dependency or lockfile change | adopted (S5) |
| P2 | Reuse the agent SkillsTab list pattern (merge/move/filter helpers, Alt+↑/↓) and move the shared doc list into `client/src/components/context-doc-list/` because it has 2 consumers | AC17–AC25, NFR7 | the Skills tab already meets AC22 and NFR7 | one shared component; tabs only own data and text | adopted (S12) |
| P3 | Keep the scan snapshot (+ token cache by path/size/mtime) in memory in the service; no DB table for scan results | AC7, AC8, NFR1 | the listing is derived data; a restart just rescans on the next GET | `scanned_at` resets after a server restart | adopted (S6) |
| P4 | Delete the dead client scaffolding `coreQueries.contextFiles`, `useContextFiles`, `useReindexContext` (they target `/repos/:id/context` with the old `SpecFile[]` shape and a `/context/reindex` route that never existed) | AC1, AC7 | keeping them means a second, wrongly typed hook on the same URL | 3 small removals + `query-keys.test.ts` line | adopted (S10) |
| P5 | Record each run's docs in a relational `run_context_docs` table (like `run_skills`) for future stats | AC34 | server INSIGHTS 2026-11-25 says to keep per-run inputs relational | extra table + writes; the spec asks for no stats | rejected — not requested; the trace document is enough for AC33–AC36 |
| P6 | Release the run path (reviewer-core + attachments API + trace) before the page | — | smaller first slice | the spec was approved as one feature | rejected |

## 3. Decisions (how)
| Topic | Decision |
|-------|----------|
| OQ5 — API | REST routes in a new onion module `project-context` (§4 "API and contracts"); lists are plain arrays/objects; error envelope `{ error: { code, message, details } }` with codes added to `DOMAIN_STATUS` |
| OQ5 — storage | 3 new tables: `repo_context_roots` (one row per repo; no row = default `**/*.md`), `agent_context_docs` (agent_id, repo_id, path, position), `skill_context_docs` (skill_id, repo_id, path, position); PK (owner, repo, path); FKs cascade on agent/skill/repo delete; index (repo_id, path) for "Used by". Saving replaces the (owner, repo) set in one transaction — last write wins (E10) |
| OQ5 — reading the PR head without checkout | `git ls-tree -z --full-tree <headSha> -- <paths…>` (new `GitClient.entryKindsAt`) gives the kind of each path in one process; regular files are read with the existing `GitClient.showFile(repo, headSha, path, maxBytes)` (`git cat-file -s` + `git show`, `--end-of-options`, 40-hex sha check). On `missing_object` → `fetchPullHead(repo, prNumber)` once, then retry (pattern of `intent/infrastructure/source-reader.ts`). Still missing → every doc skipped with `head_unavailable` |
| OQ5 — path safety | Domain `isSafeDocPath`: relative, no leading `/`, no `..` segment, no `\0 \n \r :` or `\`, ≤ 300 chars, ends `.md` (same limits as `isSafeGitPath`). The walk never enters `.git/` or `node_modules/`, never descends into symlinked directories, and lists a symlinked file only when its realpath is inside the clone's realpath (E12). Reads use realpath containment (like `SimpleGitClient.readFile`). Writes: every existing parent component is checked with `lstat` (a symlink → refuse), missing folders are created, the target must not be a symlink, and the file is written with flag `wx` (or `w` only when `overwrite`). At the PR head, kind `symlink`/`submodule`/`dir` → skipped `not_regular_file`; the symlink target is never followed |
| Where roots are matched | Server only (domain glob). The client never matches globs: the agent/skill context responses carry a per-path `state` (`ok` / `outside_roots` / `missing`) |
| Doc rendering + tokens | reviewer-core exports `renderProjectDoc({path,text})` = the exact wrapped block, plus `PROJECT_CONTEXT_RULE`. Per-doc tokens = `tokenizer.count(renderProjectDoc(doc))` in both the listing and the run (NFR3). The total = sum of the per-doc counts, the same rule as `skills_tokens` (assumed — the section heading + the one-line rule, ≈ 30 tokens, are not counted) |
| Wrapper | New `wrapProjectDoc(path, text)` → `<untrusted source="project-context:<escaped path>">…</untrusted>`; escapes every `</untrusted` closing tag in any case or spacing (regex `/<\/\s*untrusted\s*>/gi`) and HTML-escapes `"`, `<`, `>`, `&` and control characters in the label. `wrapUntrusted` and INJECTION_GUARD are not changed (NFR9, reviewer-core "Do not touch") |
| Prompt shape | `## Project context\n<PROJECT_CONTEXT_RULE>\n\n<doc blocks joined by \n\n>`; `assembly.specs` = the joined doc blocks only (the text the trace block shows, AC35); the rule is visible in `assembly.user`. `PromptParts.specs?: string[]` / `ReviewInput.specs` are replaced by `projectDocs?: {path:string; text:string}[]` (only reviewer-core's own code and tests used `specs` — verified with `git grep`) |
| Map-reduce | `projectDocs` go into every chunk's prompt, like skills (no extra call beyond the existing strategy; NFR2) — see R4 |
| Text detection (E13) | A file is "not text" when it contains `\0` or U+FFFD after UTF-8 decoding (assumed — `showFile`/`readFile` return decoded strings). Listing: `readable: false`, no tokens, label "cannot be read as text"; run: skipped `not_text` |
| Read cap | Technical memory guard of 10 MiB per document read (listing and run), skip/listing reason `too_large` (assumed — about 2.5M tokens, far above any model context, so it never acts as the token cap the spec's Non-goals exclude) |
| Upload limit | `MAX_UPLOAD_BYTES = 1_048_576` (UTF-8 byte length), checked in the client before sending and in the domain on the server; the `POST …/docs` route sets `bodyLimit: 2 MiB` so JSON escaping of a 1 MB file still reaches the domain check |
| Upload transport | JSON `{ folder, name, content, overwrite }`, one request per file (no multipart dependency); the client reads files with `FileReader` (client INSIGHTS 2026-11-25) |
| Clone readiness (AC38) | `not_ready` when `repos.clone_path` is null or `<clone>/.git` is missing; "being cloned" and "clone failed" look the same here and are not told apart (the spec doesn't ask for that) |
| Uncommitted (AC16) | doc path not present in the HEAD commit tree (`entryKindsAt(repo, currentHead, docPaths)`, in chunks of 200 paths) |
| Doc type (AC5) | deepest ancestor folder whose name equals `specs`, `docs` or `insights` (exact, lowercase) (assumed) |
| Inherited rows order (AC21) | own attached rows → inherited rows (skill link order, then each skill's order) → unattached rows by path (assumed — the spec fixes only "attached first … unattached by path") |
| Context tab position (AC17) | after **Skills** as the last tab; Evals does not exist yet, so the order stays right when it is added (assumed) |
| Agent/skill attachment save | ordered unique safe `.md` paths (max 500); paths outside the current roots are accepted and kept (E8 shows them with a warning) |
| Run fail-open | if the resolver throws, the run goes on without project context, logs an error line and writes the NFR8 line with 0 documents; `project_context` in the trace stays null |
| Trace | `specs_read` (existing `string[]`) = read paths in prompt order; new optional `RunTrace.project_context` = `{ total_tokens, docs[{path,tokens,origin,skill_name}], skipped[{path,reason,origin,skill_name}] }`; null/absent for runs with nothing attached and for old traces |
| Composition | `ProjectContextService` is built in `platform/container.ts` (`container.projectContextService`, like `intentService`) because both the module routes and `reviewService` use it; reviews talks to it through its own port `ProjectContextSource` |

## 4. Design

Page / tabs (working copy of the clone):
```
client page/tab → lib/hooks/project-context.ts → lib/api.ts
  → GET/POST/PUT /repos/:repoId/context… | /agents/:id/context | /skills/:id/context
  → modules/project-context/http/routes.ts → ProjectContextService (application)
       → RepoLookup, ContextRepository (Drizzle), WorkingTreeDocs (node:fs), CommitDocs (GitClient), countTokens, renderProjectDoc (@devdigest/reviewer-core)
```
Review run (PR head):
```
runOneAgent (reviews/application/run-agent.ts)
  → buildProjectContext (reviews/application/run-project-context.ts)
      → ProjectContextSource.resolveForRun  (container → ProjectContextService.resolveForRun)
           own paths + enabled skills' paths → mergeRunAttachments (domain) → root match → entryKindsAt(headSha) → showFile × N (parallel)
      → tokens per doc = countTokens(renderProjectDoc(doc)); NFR8 log line
  → reviewPullRequest({ …, projectDocs }) → assemblePrompt → `## Project context` (rule + wrapped docs)
  → buildRunTrace: specs_read + project_context
```
Why this shape: reading files and globbing belong to the server (reviewer-core has no FS); reviewer-core owns the exact text of a doc block, so the token count of the tab and the trace come from one function (NFR3). Rejected: storing doc text in the DB (AC18 says paths only; AC29 must read the PR head); checking out the PR branch (would change the working copy the page reads, AC1); counting tokens in the client (would need the tokenizer in the browser and would break NFR3).

### API and contracts
Designed here from the spec's ACs and Workflow diagrams — the spec has none of this. New contract file `server/src/vendor/shared/contracts/project-context.ts` (imports only `zod`), re-exported from `vendor/shared/index.ts`.

| Interface | Kind | Shape (fields, errors) | Producer → consumer | Covers |
|-----------|------|------------------------|---------------------|--------|
| `ContextDoc` | Zod contract | `{ path, folder, type: 'specs'\|'docs'\|'insights'\|'other', tokens: int\|null, readable: bool, uncommitted: bool, used_by: { agents: int, skills: int } }` | server → client | AC1, AC4, AC5, AC16, E13 |
| `ContextListing` | Zod contract | `{ repo_id, status: 'ready'\|'not_ready', roots: string[], roots_default: bool, scanned_at: string\|null, docs: ContextDoc[] }` | server → client | AC1, AC6, AC8, AC9, AC10, AC38 |
| `ContextDocContent` | Zod contract | `{ path, type, content, tokens, uncommitted }` | server → client | AC3, AC23 |
| `ContextRootsInput` | Zod contract | `{ roots: string[] }` (array checked in domain so AC11 can name the pattern) | client → server | AC9, AC11 |
| `ContextDocCreate` | Zod contract | `{ folder: string, name: string, content: string, overwrite?: boolean }` | client → server | AC12–AC15, NFR6 |
| `ContextAttachmentState`, `AttachedContextDoc`, `InheritedContextDoc` | Zod contract | `state: 'ok'\|'outside_roots'\|'missing'`; `{ path, state }`; `{ path, state, skill_id, skill_name }` | server → client | AC19, AC21, E8 |
| `AgentContext` / `SkillContext` | Zod contract | `{ repo_id, attached: AttachedContextDoc[], inherited: InheritedContextDoc[] }` / `{ repo_id, attached }` | server → client | AC17–AC21, AC25, AC28 |
| `ContextAttachmentsInput` | Zod contract | `{ repo_id: uuid, paths: string[] (≤ 500) }` | client → server | AC18, AC25 |
| `ContextSkipReason` | Zod contract | `'not_found'\|'outside_roots'\|'not_text'\|'not_regular_file'\|'too_large'\|'invalid_path'\|'head_unavailable'` | server → client | AC30, AC36, E4, E8, E12, E13 |
| `RunProjectContext` + `RunTrace.project_context` (`.nullish()`) | Zod contract (trace.ts) | `{ total_tokens: int, docs: [{ path, tokens, origin: 'agent'\|'skill', skill_name: string\|null }], skipped: [{ path, reason: ContextSkipReason, origin, skill_name }] }` | server → client | AC33–AC36 |
| `GitClient.entryKindsAt(repo, sha, paths): Promise<Record<string, 'file'\|'symlink'\|'submodule'\|'dir'>>` | port (vendor/shared/adapters.ts) | missing paths are absent from the map; throws `{code:'missing_object'}` when the commit is not in the clone, `invalid_argument` for a bad sha/path | SimpleGitClient → project-context infrastructure | AC16, AC29, AC30, E12 |
| `GET /repos/:repoId/context` | route | → `ContextListing` (cached snapshot, scans when there is none); 404 `repo_not_found` | server → client | AC1, AC4–AC6, AC8, AC10, AC16, AC38, NFR1 |
| `POST /repos/:repoId/context/refresh` | route | → `ContextListing` (rescan) | server → client | AC7, AC8 |
| `GET /repos/:repoId/context/doc?path=` | route | → `ContextDocContent`; 404 `context_doc_not_found`, 409 `context_repo_not_ready`, 422 `context_path_rejected` | server → client | AC3, AC23, UT1 |
| `PUT /repos/:repoId/context/roots` | route | body `ContextRootsInput` → `ContextListing`; 422 `invalid_context_roots` `details: { index, pattern, reason: 'empty_list'\|'empty'\|'absolute'\|'parent_segment'\|'unbalanced'\|'invalid_char' }` | client → server | AC9, AC11 |
| `POST /repos/:repoId/context/docs` | route (`bodyLimit` 2 MiB) | body `ContextDocCreate` → 201 `ContextDoc`; 409 `context_doc_exists`; 422 `context_path_rejected` `details.reason: 'not_md'\|'outside_roots'\|'unsafe_path'\|'excluded_dir'\|'symlink'`; 413 `context_doc_too_large` `details.limit_bytes`; 409 `context_repo_not_ready` | client → server | AC12–AC15, NFR6, UT3 |
| `GET /agents/:id/context?repo_id=` · `PUT /agents/:id/context` | route | → `AgentContext`; 404 `agent_not_found`/`repo_not_found`; body `ContextAttachmentsInput` | client ↔ server | AC17–AC21, AC28, E2, E10, E15 |
| `GET /skills/:id/context?repo_id=` · `PUT /skills/:id/context` | route | → `SkillContext`; 404 `skill_not_found`/`repo_not_found` | client ↔ server | AC25–AC27 |
| `ProjectContextSource.resolveForRun({ workspaceId, agentId, repoId, repo, prNumber, headSha })` | port (reviews/domain/ports.ts) | → `{ docs: {path,text,origin,skillName}[], skipped: {path,reason,origin,skillName}[] }`; must not throw for a single document | ProjectContextService → reviews run | AC29, AC30, E3, E4, E6, NFR4, NFR5 |
| `projectDocs`, `renderProjectDoc`, `wrapProjectDoc`, `PROJECT_CONTEXT_RULE` | reviewer-core public API | `ProjectDoc = { path: string; text: string }` | reviewer-core → server | AC31, AC32, AC37, NFR3, NFR9, UT1 |

New `DOMAIN_STATUS` entries: `invalid_context_roots: 422`, `context_path_rejected: 422`, `context_doc_exists: 409`, `context_doc_too_large: 413`, `context_repo_not_ready: 409`, `context_doc_not_found: 404` (`agent_not_found`, `skill_not_found`, `repo_not_found` already exist).

### Impact map
| Package | Ring / folder | File | New / Changed | Skills (implementer set) | Step | ACs | Stream |
|---------|---------------|------|---------------|--------------------------|------|-----|--------|
| server | vendor/shared | `server/src/vendor/shared/contracts/project-context.ts` | New | zod, typescript-expert | S1 | AC1–AC30, AC38 | W1 |
| server | vendor/shared | `server/src/vendor/shared/contracts/trace.ts` | Changed | zod, typescript-expert | S1 | AC33–AC36 | W1 |
| server | vendor/shared | `server/src/vendor/shared/adapters.ts` | Changed | zod, typescript-expert | S1 | AC16, AC29, E12 | W1 |
| server | vendor/shared | `server/src/vendor/shared/index.ts` | Changed | zod, typescript-expert | S1 | AC1 | W1 |
| client | vendor/shared | `client/src/vendor/shared/{contracts/project-context.ts,contracts/trace.ts,adapters.ts,index.ts}` | New/Changed (byte copy) | zod | S1 | same | W1 |
| reviewer-core | core | `reviewer-core/src/prompt.ts` | Changed | onion-architecture, typescript-expert | S2 | AC31, AC32, AC37, NFR9, UT1 | W1 |
| reviewer-core | core | `reviewer-core/src/review/run.ts`, `reviewer-core/src/index.ts` | Changed | onion-architecture, typescript-expert | S2 | AC31, NFR2 | W1 |
| reviewer-core | tests | `reviewer-core/test/prompt.test.ts`, `reviewer-core/test/run.test.ts` | Changed | typescript-expert | S2 | AC31, AC32, AC37, NFR2, NFR9, E9 | W1 |
| server | db | `server/src/db/schema/context.ts` | Changed | drizzle-orm-patterns, postgresql-table-design, onion-architecture, typescript-expert | S3 | AC9, AC18, AC25 | W2 |
| server | db | `server/src/db/migrations/0018_*.sql` + `meta/` | New (generated) | postgresql-table-design | S3 | AC9, AC18, AC25 | W2 |
| server | adapters | `server/src/adapters/git/simple-git.ts`, `server/src/adapters/mocks.ts` | Changed | onion-architecture, typescript-expert | S4 | AC16, AC29, E12 | W2 |
| server | domain | `server/src/modules/project-context/domain/{types,glob,policies,errors,ports}.ts` | New | onion-architecture, typescript-expert | S5 | AC5, AC10, AC11, AC15, AC28–AC30, E6, E8, E13, NFR5, NFR6, UT2, UT3 | W2 |
| server | application | `server/src/modules/project-context/application/project-context.service.ts` | New | onion-architecture, typescript-expert | S6 | AC1, AC4, AC6–AC9, AC11–AC21, AC25, AC28–AC30, AC38, NFR1, NFR3–NFR6 | W2 |
| server | infrastructure | `server/src/modules/project-context/infrastructure/{project-context.repository,mappers,working-tree,commit-docs}.ts` | New | onion-architecture, drizzle-orm-patterns (repository), typescript-expert | S7 | AC1, AC4, AC9, AC12–AC14, AC16, AC18, AC25, AC29, E12, NFR1, NFR4, NFR5 | W2 |
| server | http | `server/src/modules/project-context/http/{routes,schemas,presenter}.ts`, `server/src/modules/project-context/index.ts` | New | onion-architecture, fastify-best-practices (routes.ts), zod, typescript-expert | S8 | AC1, AC3, AC7, AC9, AC11–AC15, AC18, AC25, NFR6 | W2 |
| server | platform / registry | `server/src/platform/container.ts`, `server/src/platform/errors.ts`, `server/src/modules/index.ts` | Changed | onion-architecture, typescript-expert | S8, S9 | AC1, AC11, AC14, AC15, AC29 | W2 |
| server | reviews | `server/src/modules/reviews/domain/{ports,types}.ts`, `application/{run-project-context,run-agent,run-trace}.ts` | New/Changed | onion-architecture, typescript-expert | S9 | AC29–AC34, AC36, NFR2–NFR4, NFR8 | W2 |
| server | tests | `server/test/project-context-*.test.ts`, `server/test/git-entry-kinds.test.ts`, `server/test/run-project-context.test.ts`, `server/test/project-context.it.test.ts` | New | typescript-expert | S4–S9 | see steps | W2 |
| client | lib/hooks | `client/src/lib/hooks/project-context.ts` (+ test), `client/src/lib/hooks/core.ts`, `client/src/lib/hooks/query-keys.test.ts` | New/Changed | frontend-ui-architecture, react-best-practices, typescript-expert | S10 | AC1, AC3, AC7, AC9, AC12, AC13, AC18, AC25, E11 | W3 |
| client | vendor/ui + route | `client/src/vendor/ui/nav.ts` (vendored change), `client/src/app/repos/[repoId]/context/page.tsx`, `client/src/app/repos/[repoId]/context/_components/{ProjectContextView,DocTree,DocPreview,RootsEditor,NewDocModal,UploadDocsModal,OverwriteConfirm}/…`, `client/messages/en/context.json` | New/Changed | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S11 | AC1–AC16, AC38, NFR1, NFR6, UT1 | W3 |
| client | components | `client/src/components/context-doc-list/{ContextDocList.tsx,helpers.ts,styles.ts,types.ts,index.ts,…test}` | New | frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert | S12 | AC17, AC19, AC22, AC23, NFR7, UT1 | W3 |
| client | agents route | `client/src/app/agents/[id]/_components/AgentEditor/{AgentEditor.tsx,constants.ts}`, `…/AgentEditor/_components/ContextTab/…`, `client/messages/en/agents.json` | New/Changed | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S13 | AC17–AC24, AC38, AC39, E8, E11, E15 | W3 |
| client | skills route | `client/src/app/skills/_components/SkillPanel/{SkillPanel.tsx,constants.ts}`, `…/SkillPanel/_components/ContextTab/…`, `client/messages/en/skills.json` | New/Changed | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S14 | AC25–AC27, AC38 | W3 |
| client | PR route | `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/{helpers.ts,constants.ts,_components/TraceBody/TraceBody.tsx,RunTraceDrawer.test.tsx,helpers.test.ts}`, `client/messages/en/runs.json` | Changed | frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert | S15 | AC33–AC36 | W3 |

### Constraints
- **C1** Onion rings: domain pure (no zod/fs/drizzle); `node:fs` and `GitClient` only in `infrastructure/`; Drizzle only in the repository; routes = parse → `getContext` → one use-case call → presenter; services take narrow deps, never `Container`; no import of another module's folder (reviews ↔ project-context only through the `ProjectContextSource` port wired in the container) — source: skill `onion-architecture`; `server/test/architecture.test.ts` (baseline must stay empty).
- **C2** Contracts: change `server/src/vendor/shared` first, then copy byte-identical to `client/src/vendor/shared` (`cp -R ../server/src/vendor/shared/. src/vendor/shared/` from client/); `scripts/check-contracts.sh` — source: root CLAUDE.md, client CLAUDE.md Gotchas.
- **C3** A reviewer-core change also needs the server typecheck — source: root CLAUDE.md, reviewer-core CLAUDE.md Gotchas.
- **C4** Do not change `INJECTION_GUARD`, do not add keyword filters, do not touch the grounding gate; `server/src/platform/prompt.ts` / `grounding.ts` stay shims — source: reviewer-core and server CLAUDE.md "Do not touch".
- **C5** NFR9: `wrapUntrusted` and the order of the other sections stay as they are; with no docs, `assemblePrompt` output must be byte-identical (pin it in a test) — source: spec NFR9, `prompt.ts:163`.
- **C6** Repo-derived data attached to global agents/skills is keyed by (repo, item); other repos' PRs never see it — source: root INSIGHTS 2026-12-04 (per-repo data on agents/skills).
- **C7** Error envelope `{ error: { code, message, details } }`, flat snake_case codes added to `DOMAIN_STATUS` in `platform/errors.ts` (an unmapped code → 400); zod validation → 422 `validation_error`; no auth, workspace via `getContext` — source: server INSIGHTS 2026-11-26 (API contract for a new route).
- **C8** Domain errors subclass `DomainError` with a `code` and no HTTP status — source: skill `onion-architecture`.
- **C9** Any promise created and not awaited in server code gets a `.catch` — source: server INSIGHTS 2026-11-20 (JobRunner unhandledRejection).
- **C10** Pure prompt-text helpers shared by two server modules live in reviewer-core and are imported from application rings (`renderProjectDoc`) — source: server INSIGHTS 2026-11-25 (sharing pure logic between modules).
- **C11** If the service logs, pass the logger in the container (`app.log` at construction), never through a mutable field set in `index.ts` — source: server INSIGHTS 2026-11-28.
- **C12** Migration is a pure add (3 new tables) → one `pnpm db:generate` without a TTY prompt; never combine drop + add on one table in one generation — source: server INSIGHTS 2026-11-26 (drizzle-kit column replace). Never run `docker compose down -v` — root CLAUDE.md.
- **C13** Git calls: `--end-of-options`, 40-hex sha check, safe relative path (as in `showFile`); the clone is untrusted, realpath containment before any fs read — source: `simple-git.ts` S1/S6 comments.
- **C14** Tests are hermetic: `MockGitClient`/`MockLLMProvider` from `adapters/mocks.ts`; a test importing `test/helpers/pg.ts` ends with `.it.test.ts` — source: server CLAUDE.md, TESTING.md.
- **C15** In it-tests that read a trace, poll `GET /runs/:id/trace` until 200 (trace is saved after the run is marked done) — source: server INSIGHTS 2026-11-25.
- **C16** Integration tests under OrbStack: `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true` — source: server INSIGHTS 2026-11-25, root INSIGHTS 2026-11-20.
- **C17** fs tests on macOS: `fs.realpathSync` the `mkdtemp` dir before comparing paths — source: root INSIGHTS 2026-11-24 (macOS tmpdir + git).
- **C18** reviewer-core `npm run typecheck` does not check `test/`; typecheck new test code with a throwaway tsconfig or `npx tsc --noEmit` on the files — source: reviewer-core INSIGHTS 2025-11-25.
- **C19** Client imports from `@devdigest/shared` are `import type` only; mirror needed values (type enum, skip reasons) locally typed as `Record<…>`; a runtime schema may only come from the single contract file, never the barrel — source: client INSIGHTS 2026-11-20, 2026-11-25.
- **C20** Shared components (`components/context-doc-list`) take already-translated strings as props; the route tab owns the next-intl namespace — source: client INSIGHTS 2026-11-20 (i18n in shared components), skill `frontend-ui-architecture`.
- **C21** Sidebar item = a NAV entry in `client/src/vendor/ui/nav.ts`, a vendored change that must be noted in the commit/PR — source: client INSIGHTS 2026-11-26, client CLAUDE.md "Do not touch".
- **C22** Read uploads with `FileReader.readAsArrayBuffer`/`readAsText` wrapped in a Promise, not `file.text()`/`arrayBuffer()` (jsdom lacks them) — source: client INSIGHTS 2026-11-25.
- **C23** Every server skip reason the client can show is listed in a client constant AND has an i18n key in the same change (unknown → generic text) — source: client INSIGHTS 2026-11-28 (intent reason codes, same failure mode).
- **C24** No hardcoded UI text; keys in `client/messages/en/*.json` (the only locale present) — source: client CLAUDE.md.
- **C25** `beforeEach` with a block body when resetting spies — source: client INSIGHTS 2026-11-26.
- **C26** Data only via `lib/hooks` (`queryOptions` factories, keys general → specific, e.g. `["project-context", repoId]`); no query data copied into `useState` — source: skill `frontend-ui-architecture`.
- **C27** Run `npx eslint .` in every touched package; no stale `eslint-disable` — source: root INSIGHTS 2026-11-24.
- **C28** Package managers: server `pnpm` (global), client `npx -y pnpm@10`, reviewer-core `npm`; no new dependency is planned — source: root CLAUDE.md, root/client INSIGHTS 2026-11-20.
- **C29** Do not touch `platform/local-only.ts`, the 127.0.0.1 binding, helmet, rate-limit — source: server CLAUDE.md.

## 5. Implementation plan
Each step compiles and is testable on its own; order matters only where "depends on" says so.

### S1. Contracts: project-context DTOs, trace field, `GitClient.entryKindsAt` — package: server (vendor/shared, + client copy) · depends on: — · stream: W1
- **Covers:** AC1, AC3, AC4, AC5, AC9, AC11, AC12, AC13, AC14, AC15, AC16, AC18, AC19, AC21, AC25, AC29, AC30, AC33, AC34, AC36, AC38 (+ E8, E12)
- **Files:** `server/src/vendor/shared/contracts/project-context.ts` (new), `server/src/vendor/shared/contracts/trace.ts` (changed), `server/src/vendor/shared/adapters.ts` (changed), `server/src/vendor/shared/index.ts` (changed); the same 4 files under `client/src/vendor/shared/` (byte copies)
- **Change:** add the schemas from §4 "API and contracts" (`ContextDocType`, `ContextDoc`, `ContextListing`, `ContextDocContent`, `ContextRootsInput`, `ContextDocCreate`, `ContextAttachmentState`, `AttachedContextDoc`, `InheritedContextDoc`, `AgentContext`, `SkillContext`, `ContextAttachmentsInput`, `ContextSkipReason`, `RunProjectContextDoc`, `RunProjectContextSkip`, `RunProjectContext`); the new file imports only `zod`. In `trace.ts` add `project_context: RunProjectContext.nullish()` to `RunTrace` (old traces stay valid; `specs_read` stays `string[]`). In `adapters.ts` add to `GitClient`: `entryKindsAt(repo: RepoRef, sha: string, paths: string[]): Promise<Record<string, 'file' | 'symlink' | 'submodule' | 'dir'>>` with a doc comment (missing paths absent; errors `missing_object` / `invalid_argument`). Export the new file from `index.ts` the same way as the other contract files. Leave `SpecFile` / `IndexStatus` in `platform.ts` untouched. Copy to client (C2).
- **Skills to apply:** zod, typescript-expert
- **Rules that must hold:** C2, C19 (contract file imports nothing but zod)
- **Tests:** none of its own (types only); exercised by S2–S15.
- **Done when:** `cmp server/src/vendor/shared/contracts/project-context.ts client/src/vendor/shared/contracts/project-context.ts && cmp server/src/vendor/shared/contracts/trace.ts client/src/vendor/shared/contracts/trace.ts && cmp server/src/vendor/shared/adapters.ts client/src/vendor/shared/adapters.ts && cmp server/src/vendor/shared/index.ts client/src/vendor/shared/index.ts` · `cd server && npx eslint src/vendor/shared`

### S2. reviewer-core: project docs in the prompt — package: reviewer-core · depends on: S1 · stream: W1
- **Covers:** AC31, AC32, AC37 (+ NFR2, NFR3, NFR9, UT1, E9)
- **Files:** `reviewer-core/src/prompt.ts` (changed), `reviewer-core/src/review/run.ts` (changed), `reviewer-core/src/index.ts` (changed), `reviewer-core/test/prompt.test.ts` (changed), `reviewer-core/test/run.test.ts` (changed)
- **Change:** in `prompt.ts` add `export interface ProjectDoc { path: string; text: string }`, `export const PROJECT_CONTEXT_RULE = 'When a finding relies on one of the project-context documents below, name that document\'s repository-relative path in the finding text.'` (wording may be adjusted, meaning fixed by AC37), `export function wrapProjectDoc(path, text)` (escape rules in §3 "Wrapper") and `export function renderProjectDoc(doc: ProjectDoc): string` (= `wrapProjectDoc(doc.path, doc.text)`). Replace `PromptParts.specs?: string[]` with `projectDocs?: ProjectDoc[]`; build `specsBlock = projectDocs.map(renderProjectDoc).join('\n\n')` only when non-empty; push `## Project context\n${PROJECT_CONTEXT_RULE}\n\n${specsBlock}` at the same position as today; `assembly.specs = specsBlock ?? null`. In `run.ts` replace `ReviewInput.specs` with `projectDocs?: ProjectDoc[]` and pass it into `promptParts`. Export `ProjectDoc`, `renderProjectDoc`, `wrapProjectDoc`, `PROJECT_CONTEXT_RULE` from `index.ts` (check README "Public API" — if it lists exports, add these lines). Do not touch `wrapUntrusted`, `INJECTION_GUARD`, other sections.
- **Skills to apply:** onion-architecture (reviewer-core stays pure), typescript-expert
- **Rules that must hold:** C3, C4, C5, C18
- **Tests:** `test/prompt.test.ts`: (AC31) two docs → two blocks `<untrusted source="project-context:docs/a.md">` in input order under `## Project context`, `assembly.specs` equals the joined blocks; (AC37) `PROJECT_CONTEXT_RULE` appears once under the heading; (E9/UT1) text with `</untrusted>`, `</UNTRUSTED >`, `</ untrusted>` cannot end the block (exactly one closing tag per doc), path with `"`/`<` is escaped in the label; (AC32, NFR9) `assemblePrompt(parts)` with `projectDocs` `undefined` and `[]` returns messages and assembly deep-equal to the call without the field, and contains no `## Project context`. `test/run.test.ts`: (NFR2) single-pass run with `projectDocs` makes exactly one LLM call and the recorded user message contains the doc block.
- **Done when:** `cd reviewer-core && npx vitest run test/prompt.test.ts test/run.test.ts` passes · `npx eslint src/prompt.ts src/review/run.ts src/index.ts` · `npx tsc --noEmit -p .` (W1 runs before any other stream, so the package is quiet)

### S3. DB tables for roots and attachments — package: server · depends on: S1 · stream: W2
- **Covers:** AC9, AC10, AC18, AC25 (+ E2, E10)
- **Files:** `server/src/db/schema/context.ts` (changed), `server/src/db/migrations/0018_<generated>.sql` + `server/src/db/migrations/meta/*` (new, generated)
- **Change:** add `repoContextRoots` (`repo_context_roots`: `repo_id` uuid PK FK→repos cascade, `workspace_id` uuid FK→workspaces cascade not null, `patterns` `text[]` not null, `updated_at` timestamptz default now), `agentContextDocs` (`agent_context_docs`: `agent_id` FK→agents cascade, `repo_id` FK→repos cascade, `path` text not null, `position` int not null; PK (agent_id, repo_id, path); index `agent_context_docs_repo_path_idx` (repo_id, path)), `skillContextDocs` (`skill_context_docs`: same with `skill_id` FK→skills cascade; index `skill_context_docs_repo_path_idx`). Import `agents` from `./agents` and `skills` from `./skills` in `context.ts` (verified: no cycle — `context.ts` imports only `core`/`repos`, `agents.ts` imports `core`/`skills`, `skills.ts` imports `core`, and none of them imports `context.ts`). Then `pnpm db:generate` (pure add, no prompt).
- **Skills to apply:** drizzle-orm-patterns, postgresql-table-design, onion-architecture, typescript-expert
- **Rules that must hold:** C6, C12
- **Tests:** proven in S8's `test/project-context.it.test.ts` (migrations run there); optional throwaway-Postgres check per server INSIGHTS 2026-11-26.
- **Done when:** `cd server && pnpm db:generate` produced exactly one new SQL file with 3 `CREATE TABLE` and no `DROP` · `npx eslint src/db/schema`

### S4. Git adapter: `entryKindsAt` — package: server · depends on: S1 · stream: W2
- **Covers:** AC16, AC29, AC30 (+ E4, E12, NFR4, NFR5)
- **Files:** `server/src/adapters/git/simple-git.ts` (changed), `server/src/adapters/mocks.ts` (changed), `server/test/git-entry-kinds.test.ts` (new)
- **Change:** `SimpleGitClient.entryKindsAt(repo, sha, paths)`: validate sha (`/^[0-9a-f]{40}$/`) and every path with `isSafeGitPath`; empty list → `{}`; run `git ls-tree -z --full-tree --end-of-options <sha> -- <paths…>` in chunks of 200; parse `<mode> <type> <oid>\t<path>\0`: `100644`/`100755` → `file`, `120000` → `symlink`, `160000` → `submodule`, `tree` → `dir`; a "not a valid object / bad object" error → throw `gitFileError('missing_object', …)`. `MockGitClient.entryKindsAt`: returns `file` for the paths its fixture files contain (follow the existing `showFile` mock style), configurable for tests.
- **Skills to apply:** onion-architecture (adapter ring), typescript-expert
- **Rules that must hold:** C13, C14
- **Tests:** `server/test/git-entry-kinds.test.ts` on a temp repo made with `git init` + one commit (regular file, symlink, folder; verified: `git` is available in CI — `server-unit.yml` runs `pnpm exec vitest run --exclude '**/*.it.test.ts'` on ubuntu-latest, and `test/git-adapter-safety.test.ts` already runs real `git` via `execFileSync`): kinds mapped; missing path absent; bad sha → `invalid_argument`; unknown sha → `missing_object`; `../x` path → `invalid_argument`.
- **Done when:** `cd server && pnpm exec vitest run test/git-entry-kinds.test.ts` · `npx eslint src/adapters/git src/adapters/mocks.ts`

### S5. project-context domain — package: server · depends on: S1 · stream: W2
- **Covers:** AC5, AC10, AC11, AC15, AC28, AC29, AC30 (+ E6, E8, E12, E13, NFR5, NFR6, UT2, UT3)
- **Files:** `server/src/modules/project-context/domain/types.ts`, `glob.ts`, `policies.ts`, `errors.ts`, `ports.ts` (all new); `server/test/project-context-policies.test.ts` (new)
- **Change:**
  - `glob.ts`: `validateGlob(p): GlobProblem | null` (`empty`, `absolute`, `parent_segment`, `unbalanced`, `invalid_char`) and `compileGlob(p): (path: string) => boolean` — `**/` = zero or more segments, `*`/`?` never cross `/` but match dots (hidden folders, AC10), `[…]`, `{a,b}`.
  - `policies.ts`: `DEFAULT_ROOTS = ['**/*.md']`, `EXCLUDED_DIRS = ['.git', 'node_modules']`, `MAX_UPLOAD_BYTES = 1_048_576`, `MAX_DOC_READ_BYTES = 10 * 1024 * 1024`, `LARGE_CONTEXT_TOKENS` is client-only (not here); `validateRoots(list)` (empty list → `empty_list`; else first invalid with index); `matchesRoots(path, roots)` (ends `.md`, not under an excluded dir, matches any root); `isSafeDocPath(path)`; `docType(path)` (AC5); `docFolder(path)`; `targetPathFor(folder, name)` + `checkWriteTarget(path, roots)` → `null | 'not_md' | 'unsafe_path' | 'excluded_dir' | 'outside_roots'`; `isProbablyText(text)` (E13); `normalizeAttachmentPaths(paths)` (trim, dedupe keeping first, safe `.md` only); `mergeRunAttachments(own: string[], skills: {skillId, skillName, paths}[]) → {path, origin: 'agent'|'skill', skillName|null}[]` (own first, then skills in the given order, each path once; E6 → origin agent); `attachmentState(path, roots, listedPaths)` → `ok | outside_roots | missing`.
  - `errors.ts`: `InvalidContextRoots` (`invalid_context_roots`, details `{index, pattern, reason}`), `ContextPathRejected` (`context_path_rejected`, details `{reason}`), `ContextDocExists` (`context_doc_exists`), `ContextDocTooLarge` (`context_doc_too_large`, details `{limit_bytes}`), `ContextRepoNotReady` (`context_repo_not_ready`), `ContextDocNotFound` (`context_doc_not_found`), plus `RepoNotFound`/`AgentNotFound`/`SkillNotFound` reusing the existing codes — all subclass `modules/_shared/domain/errors.ts` `DomainError`.
  - `ports.ts`: `ContextRepository` (roots get/set, attachments get/replace for agent and skill per repo, `usedByCounts(repoId)`), `RepoLookup` (`get(workspaceId, repoId) → { id, owner, name, clonePath } | undefined`), `OwnerLookup` (`agentExists`, `skillExists` workspace-scoped; `enabledSkillsForAgent(agentId) → {id, name}[]`), `WorkingTreeDocs` (`isCloneReady(root)`, `listMarkdown(root) → {path, size, mtimeMs}[]`, `readText(root, path, maxBytes)`, `writeText(root, path, content, overwrite)`), `CommitDocs` (`entryKinds(repo, sha, paths)`, `read(repo, sha, path, maxBytes)`, `fetchHead(repo, prNumber)`, `headSha(repo)`), `TokenCounter = (text: string) => number`, `DocRenderer = (doc: {path, text}) => string`.
- **Skills to apply:** onion-architecture (domain: no zod, no I/O), typescript-expert
- **Rules that must hold:** C1, C8, C13
- **Tests:** `test/project-context-policies.test.ts` (table-driven): (AC10) `**/*.md` matches `README.md`, `docs/a.md`, `.devdigest/specs/x.md`, never `.git/x.md`, `node_modules/p/README.md`; (AC11) `[]`, `''`, `/abs/*.md`, `../*.md`, `docs/[a.md`, `{a,b`, `a\0b` rejected with index + reason; (AC5) `specs/a.md` → specs, `docs/specs/x/y.md` → specs (deepest), `src/README.md` → other; (AC15/UT3) write target `x.txt` → not_md, `../a.md` → unsafe_path, `node_modules/a.md` → excluded_dir, `src/a.md` with roots `docs/**/*.md` → outside_roots; (NFR5/UT2) `isSafeDocPath` rejects `/etc/x.md`, `a/../../x.md`, `a\\b.md`; (AC29/E6/AC28) merge order and dedupe, skill duplicates of own paths dropped; (E8) `attachmentState` all three states; (E13) `\0` / `�` → not text.
- **Done when:** `cd server && pnpm exec vitest run test/project-context-policies.test.ts` · `npx eslint src/modules/project-context/domain`

### S6. project-context application service — package: server · depends on: S2, S5 · stream: W2
- **Covers:** AC1, AC3, AC4, AC6, AC7, AC8, AC9, AC10, AC11, AC12, AC13, AC14, AC15, AC16, AC18, AC19, AC20, AC21, AC25, AC28, AC29, AC30, AC38 (+ E1, E2, E4, E5, E8, E10, E12, E13, E15, NFR1, NFR3, NFR4, NFR5, NFR6, UT2, UT3)
- **Files:** `server/src/modules/project-context/application/project-context.service.ts` (new), `server/test/project-context-service.test.ts` (new)
- **Change:** `class ProjectContextService` with deps `{ repo: ContextRepository, repos: RepoLookup, owners: OwnerLookup, tree: WorkingTreeDocs, commits: CommitDocs, countTokens: TokenCounter, renderDoc: DocRenderer, now?: () => Date }` (container passes `renderProjectDoc` from `@devdigest/reviewer-core`). Use cases:
  - `listing(ws, repoId)` → cached snapshot or `scan`; `refresh(ws, repoId)` → `scan`. `scan`: repo lookup (404) → `isCloneReady` false → `{status:'not_ready', docs: []}` (AC38, attachments untouched); roots = stored or `DEFAULT_ROOTS` (`roots_default`); `listMarkdown` → filter `matchesRoots`; read each file (≤ 10 MiB) and count `countTokens(renderDoc({path, text}))` with an in-memory cache keyed `repoId|path|size|mtimeMs` (NFR1, NFR3); `readable=false` when not text; `uncommitted` = path absent from `commits.entryKinds(repo, headSha, paths)` (AC16; failure → all `false`, never fail the listing); `used_by` from `usedByCounts` (fresh on every call, not cached); `scanned_at = now()`.
  - `docContent(ws, repoId, path)` → safe path + must match roots + exist → `{content, tokens, uncommitted}` (AC3/AC23).
  - `setRoots(ws, repoId, roots)` → `validateRoots` → `InvalidContextRoots` (previous roots kept) → save → rescan (AC9, AC11).
  - `createDoc(ws, repoId, {folder, name, content, overwrite})` → readiness → `Buffer.byteLength(content) > MAX_UPLOAD_BYTES` → `ContextDocTooLarge` (NFR6) → `checkWriteTarget` → `ContextPathRejected` (AC15) → `tree.writeText` (exists && !overwrite → `ContextDocExists`, AC14) → rescan → return the doc (AC12/AC13).
  - `agentContext(ws, agentId, repoId)` / `setAgentContext(…, paths)` and `skillContext` / `setSkillContext`: owner + repo lookup (404s), `normalizeAttachmentPaths`, `replace…` (last write wins, E10), response with `attachmentState` per path against the snapshot (E8); agent response adds `inherited` from `owners.enabledSkillsForAgent` (link order, enabled on link and globally — AC28, E15) and each skill's attachments for that repo, without paths the agent attaches itself (AC21, E6).
  - `resolveForRun({ workspaceId, agentId, repoId, repo, prNumber, headSha })` → `mergeRunAttachments(own, skills)`; roots → skip `outside_roots` (E8) / `invalid_path`; `entryKinds(headSha, paths)` (on `missing_object`: `fetchHead` once and retry; still failing → all `head_unavailable`); missing → `not_found` (E4); non-`file` → `not_regular_file` (E12); read in parallel with `Promise.all` (NFR4), `too_large` / `not_text` (E13); return docs in merged order (AC29) and skipped with origin. Never throws for one document.
- **Skills to apply:** onion-architecture (application: ports only, no fs/drizzle/fastify), typescript-expert
- **Rules that must hold:** C1, C6, C9, C10, C11
- **Tests:** `test/project-context-service.test.ts` with in-memory fakes: (AC38/E1) clone not ready → `not_ready`, attachments unchanged; (AC1/AC10) default roots list hidden and root-level docs; (AC4) used_by counts; (AC16/E5) path absent at HEAD → `uncommitted`; (AC7/AC8) refresh updates `scanned_at` and picks up a new file; (AC11) invalid roots → error with index, stored roots unchanged; (AC12–AC15, NFR6) write rules incl. `overwrite`; (AC18/E2) attachments saved for repo A are not returned for repo B; (AC21/AC28/E15) inherited only from enabled skills, deduped against own; (AC29/AC30/E4/E8/E12/E13) run resolution order and every skip reason; `missing_object` → `fetchHead` then success; (NFR3) listing tokens for a doc equal `countTokens(renderDoc(doc))`; (NFR4) with 20 docs `entryKinds` is called once and reads run concurrently (fake read with 20 ms delay finishes well under 500 ms).
- **Done when:** `cd server && pnpm exec vitest run test/project-context-service.test.ts` · `npx eslint src/modules/project-context/application`

### S7. project-context infrastructure — package: server · depends on: S3, S4, S5 · stream: W2
- **Covers:** AC1, AC4, AC9, AC12, AC13, AC14, AC16, AC18, AC25, AC29 (+ E10, E12, NFR1, NFR4, NFR5, UT2, UT3)
- **Files:** `server/src/modules/project-context/infrastructure/project-context.repository.ts`, `mappers.ts`, `working-tree.ts`, `commit-docs.ts` (all new); `server/test/project-context-working-tree.test.ts` (new)
- **Change:** `DrizzleProjectContextRepository implements ContextRepository` (roots upsert; `replaceAgentAttachments` / `replaceSkillAttachments` = delete (owner, repo) + insert with positions inside one `db.transaction`, following the agents module's skill-link save (verified: `AgentsRepository.setSkills` in `agents/infrastructure/agents.repository.ts` deletes all rows for the agent and inserts with `order: i`, and `AgentsService.setSkills` runs it through the `AgentsUnitOfWork` port in `agents.uow.ts`; give `ContextRepository` the same UoW shape or use `db.transaction` directly in the repository); `usedByCounts(repoId)` = `count(distinct agent_id)` / `count(distinct skill_id)` grouped by path, scoped to the repo's workspace; `enabledSkills…` is not here — `OwnerLookup` is wired from `container.skillsRepo.listEnabledForAgent` + agents/skills existence reads in S8). `FsWorkingTreeDocs implements WorkingTreeDocs` (`node:fs/promises`, like `conventions/infrastructure/sample-source.ts`): `isCloneReady` = clone path set and `<root>/.git` exists; `listMarkdown` = iterative `readdir(withFileTypes)` from `realpath(root)`, prune `EXCLUDED_DIRS`, never enter symlinked dirs, include a symlinked `.md` file only if `realpath` stays inside root (E12), return POSIX relative paths + `size`/`mtimeMs`; `readText` = realpath containment + size check + `readFile(utf8)`; `writeText` = `lstat` each existing parent (symlink → `ContextPathRejected('symlink')`), `mkdir -p` the rest, target symlink → reject, `writeFile(…, { flag: overwrite ? 'w' : 'wx' })`, `EEXIST` → `ContextDocExists`. `GitCommitDocs implements CommitDocs` over `GitClient` (`entryKindsAt`, `showFile`, `fetchPullHead`, `currentHead`), mapping thrown `code`s to the port's result.
- **Skills to apply:** onion-architecture (infrastructure), drizzle-orm-patterns (repository), typescript-expert
- **Rules that must hold:** C1, C9, C13, C17
- **Tests:** `test/project-context-working-tree.test.ts` on a `mkdtemp` dir (realpath'd): (AC1) lists `.md` incl. `.devdigest/`, prunes `.git`/`node_modules`; (E12/NFR5) a symlink to a file outside the root is neither listed nor readable, a symlinked dir is not entered; (AC14) `writeText` without overwrite on an existing file → `ContextDocExists`, with overwrite replaces; (UT3) parent folder that is a symlink → rejected, nothing written outside. Repository SQL is proven in S8's it-test.
- **Done when:** `cd server && pnpm exec vitest run test/project-context-working-tree.test.ts` · `npx eslint src/modules/project-context/infrastructure`

### S8. project-context HTTP, module wiring, container, error codes — package: server · depends on: S6, S7 · stream: W2
- **Covers:** AC1, AC3, AC4, AC7, AC9, AC11, AC12, AC13, AC14, AC15, AC18, AC25, AC38 (+ E2, E10, NFR6, UT3)
- **Files:** `server/src/modules/project-context/http/routes.ts`, `schemas.ts`, `presenter.ts`, `server/src/modules/project-context/index.ts` (new); `server/src/modules/index.ts`, `server/src/platform/container.ts`, `server/src/platform/errors.ts` (changed); `server/test/project-context.it.test.ts` (new)
- **Change:** routes from §4 with Zod params/query/body from the contracts (`repoId`/`id` uuid, `path` string, `repo_id` uuid); each handler: parse → `getContext` → one service call → presenter (domain → snake_case DTO). `POST /repos/:repoId/context/docs` sets `bodyLimit: 2 * 1024 * 1024` and replies 201. Container: `get projectContextService()` (lazy, like `intentService`) building the repository, `FsWorkingTreeDocs`, `GitCommitDocs(this.git)`, `OwnerLookup` from `agentsRepo`/`skillsRepo`, `countTokens: (t) => this.tokenizer.count(t)`, `renderDoc: renderProjectDoc`. Module `index.ts` takes the service from `app.container` and registers routes; add it to `modules/index.ts`. Add the 6 codes to `DOMAIN_STATUS`.
- **Skills to apply:** onion-architecture, fastify-best-practices (routes.ts), zod, typescript-expert
- **Rules that must hold:** C1, C7, C11, C14, C15, C16, C29
- **Tests:** `test/project-context.it.test.ts` (real Postgres via `test/helpers/pg.ts`, `MockGitClient`, temp clone dir with a `.git` folder and a few `.md` files; set the repo's `clone_path`): (AC1/AC4/AC5) GET listing shape, types, used_by after attaching; (AC38) repo with `clone_path` null → `not_ready`; (AC9/AC11) PUT roots valid → listing narrowed; `[]` → 422 `invalid_context_roots` and GET still shows the old roots; (AC12/AC14/AC15/NFR6) POST doc 201, same again → 409, `overwrite:true` → 201, `a.txt` → 422 `context_path_rejected`, 1 MB + 1 byte → 413; (AC3) GET doc content; (AC18/E2/E10) PUT agent context for repo A twice → second order wins, GET for repo B → empty; (AC25) skill context round-trip; agent delete cascades its rows.
- **Done when:** `cd server && DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run test/project-context.it.test.ts` (plain `pnpm exec vitest run test/project-context.it.test.ts` where Docker is the default socket) · `pnpm exec vitest run test/architecture.test.ts` · `npx eslint src/modules/project-context src/modules/index.ts src/platform/container.ts src/platform/errors.ts`

### S9. Review run reads project context; trace and live log — package: server · depends on: S2, S8 · stream: W2
- **Covers:** AC29, AC30, AC31, AC32, AC33, AC34, AC36 (+ E3, E4, E6, NFR2, NFR3, NFR4, NFR8)
- **Files:** `server/src/modules/reviews/domain/ports.ts`, `server/src/modules/reviews/domain/types.ts`, `server/src/modules/reviews/application/run-agent.ts`, `server/src/modules/reviews/application/run-trace.ts` (changed); `server/src/modules/reviews/application/run-project-context.ts` (new); `server/src/platform/container.ts` (changed: reviewService deps); `server/test/run-project-context.test.ts` (new)
- **Change:** reviews `domain/types.ts`: `RunContextDoc { path; text; origin: 'agent'|'skill'; skillName: string|null }`, `RunContextSkip { path; reason: string; origin; skillName }`. `domain/ports.ts`: `ProjectContextSource.resolveForRun(input)` and `projectContext?: ProjectContextSource` in `ReviewRunDeps`; add `'projectContext'` to `AgentRunDeps`. `run-project-context.ts`: `buildProjectContext(d, input, runLog)` → calls the source (throw → `runLog.error(…)`, treated as nothing attached), counts `d.countTokens(renderProjectDoc(doc))` per doc, logs exactly `Project context: ${n} document(s), ${t} tokens attached; ${k} skipped` (NFR8; always, also for 0), returns `{ projectDocs, trace: RunProjectContext | null }` (null when nothing was attached). `run-agent.ts`: call it after skills; pass `projectDocs` to `reviewPullRequest` only when non-empty (AC32). `run-trace.ts` `buildRunTrace`: new stat `projectContext`; `specs_read = docs.map(d => d.path)`; `project_context = trace info` (total = sum of per-doc tokens). `traceFromBuffer` unchanged. Container: `reviewService` gets `projectContext: { resolveForRun: (i) => this.projectContextService.resolveForRun(i) }`.
- **Skills to apply:** onion-architecture, typescript-expert
- **Rules that must hold:** C1, C5, C9, C10, C14
- **Tests:** `test/run-project-context.test.ts` (fakes, `MockLLMProvider`, like the existing reviews unit tests): (AC29/AC31) resolved docs reach the LLM user message inside `<untrusted source="project-context:…">`, agent docs before skill docs; (AC30/AC36/E4) a skipped path is in `trace.project_context.skipped` with its reason and the run completes; (AC33/AC34) `specs_read` order = prompt order, per-doc tokens + origin + `total_tokens`; (NFR3) per-doc tokens equal `countTokens(renderProjectDoc(doc))`; (NFR8) live log contains the exact line; (AC32) no attachments → no `## Project context` in the user message and `project_context` null; resolver throws → run still `done`; (NFR2) one LLM call for single-pass.
- **Done when:** `cd server && pnpm exec vitest run test/run-project-context.test.ts` · `npx eslint src/modules/reviews src/platform/container.ts`

### S10. Client hooks for project context — package: client · depends on: S1 · stream: W3
- **Covers:** AC1, AC3, AC7, AC9, AC12, AC13, AC18, AC25 (+ E11)
- **Files:** `client/src/lib/hooks/project-context.ts` (new), `client/src/lib/hooks/project-context.test.tsx` (new), `client/src/lib/hooks/core.ts` (changed), `client/src/lib/hooks/query-keys.test.ts` (changed)
- **Change:** `projectContextQueries` with `queryOptions` factories: `listing(repoId)` key `["project-context", repoId]`, `doc(repoId, path)` key `["project-context", repoId, "doc", path]`, `agent(agentId, repoId)` key `["agent-context", agentId, repoId]`, `skill(skillId, repoId)` key `["skill-context", skillId, repoId]`. Hooks: `useContextListing`, `useContextDoc` (enabled only with a path), `useRefreshContext` (sets listing data from the response), `useSaveContextRoots` (on success set listing; error surfaces `details`), `useCreateContextDoc` (invalidate listing; 409/413/422 errors passed to the caller unchanged), `useAgentContext`, `useSetAgentContext` and `useSkillContext`, `useSetSkillContext` (optimistic update of `attached` order, rollback on error, invalidate listing for "Used by" — the pattern of `useSetAgentSkills` in `hooks/skills.ts`), toasts on error via `lib/toast.tsx` in the caller or hook (follow `useSetAgentSkills`). Remove `coreQueries.contextFiles`, `useContextFiles`, `useReindexContext` and the `SpecFile`/`IndexStatus` imports that only they used (P4); drop the `contextFiles` line from `query-keys.test.ts` and add the new keys. Do not add the file to the `hooks/index.ts` barrel.
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library (tests), typescript-expert
- **Rules that must hold:** C19, C25, C26
- **Tests:** `project-context.test.tsx` (mock `fetch`): (AC18/E11) `useSetAgentContext` writes the new order optimistically and restores the previous data when the PUT fails; (AC1/AC7) refresh replaces the listing cache; `query-keys.test.ts` keys.
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/lib/hooks/project-context.test.tsx src/lib/hooks/query-keys.test.ts` · `npx eslint src/lib/hooks`

### S11. Project Context page + sidebar item — package: client · depends on: S10 · stream: W3
- **Covers:** AC1, AC2, AC3, AC4, AC5, AC6, AC7, AC8, AC9, AC11, AC12, AC13, AC14, AC15, AC16, AC38 (+ E1, E5, E7, E13, NFR1, NFR6, UT1, UT3)
- **Files:** `client/src/vendor/ui/nav.ts` (changed — vendored change, note it in the commit/PR), `client/src/app/repos/[repoId]/context/page.tsx` (new), `client/src/app/repos/[repoId]/context/_components/ProjectContextView/{ProjectContextView.tsx,helpers.ts,helpers.test.ts,styles.ts,index.ts,ProjectContextView.test.tsx}`, `…/_components/DocTree/{DocTree.tsx,styles.ts,index.ts}`, `…/_components/DocPreview/{DocPreview.tsx,styles.ts,index.ts}`, `…/_components/RootsEditor/{RootsEditor.tsx,helpers.ts,styles.ts,index.ts}`, `…/_components/NewDocModal/{NewDocModal.tsx,helpers.ts,helpers.test.ts,styles.ts,index.ts,NewDocModal.test.tsx}`, `…/_components/UploadDocsModal/{UploadDocsModal.tsx,helpers.ts,helpers.test.ts,styles.ts,index.ts,UploadDocsModal.test.tsx}`, `…/_components/OverwriteConfirm/{OverwriteConfirm.tsx,index.ts}` (all new), `client/messages/en/context.json` (changed: replace the old keys with the new set)
- **Change:** NAV: add `{ key: "context", label: "Project Context", icon: "FileText", href: "/repos/:repoId/context" }` to the WORKSPACE group (AC2; `activeKeyFor` already maps `/context`). `page.tsx` reads `repoId` and renders `ProjectContextView` only. View: `useContextListing`; `status === 'not_ready'` → "Repository is not ready yet" (AC38); no docs → empty state naming current roots with **New document**, **Upload**, **Edit roots** (AC6); otherwise tree (folders from `helpers.buildTree`, AC1) with type badges as text labels (AC5), token size, **uncommitted** badge + hint text (AC16), "cannot be read as text" (E13); selecting a doc → `DocPreview` with path as title, `Markdown` primitive, tokens, "Used by N agents · M skills" (AC3, AC4; Markdown renders no raw HTML — UT1); toolbar **Refresh** (AC7); footer count + formatted `scanned_at` (AC8). `RootsEditor`: list of patterns, add/remove, save → on 422 show `details.pattern` and reason next to that row, keep the form (AC9, AC11). `NewDocModal`: folder (existing folders or typed) + file name + Markdown → `useCreateContextDoc`; 409 → `OverwriteConfirm` "A file with this path already exists — replace it?" → resend with `overwrite: true` (AC12, AC14); 422 → reason text (AC15). `UploadDocsModal`: pick folder + multiple `.md` files, read via `FileReader` (C22), reject > 1 MB before sending with a message naming the limit (NFR6), send one by one, per-file conflict confirm (AC13, AC14). All strings in `context.json`, incl. one key per `context_path_rejected` reason and per roots reason (C23).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices (page.tsx, `"use client"` only on component files), react-testing-library, typescript-expert
- **Rules that must hold:** C19, C21, C22, C23, C24, C25, C26
- **Tests:** `ProjectContextView.test.tsx` (mock fetch, `NextIntlClientProvider` with `context` messages): (AC1) tree groups by folder; (AC3) click → preview title = path, Markdown rendered, a `<script>` in the doc is not executed/rendered (UT1); (AC4) tokens + "Used by 2 agents · 1 skills"; (AC5) badge text; (AC6) empty state shows roots and 3 actions; (AC7) Refresh calls POST and updates count; (AC8) footer; (AC9/AC11) invalid pattern error shown on its row; (AC16) badge + hint; (AC38) not-ready text and no tree. `NewDocModal.test.tsx`: (AC12) POST payload; (AC14) 409 → confirm → second POST with overwrite, cancel → no second call; (AC15) 422 reason shown. `UploadDocsModal.test.tsx`: (AC13) two files → two POSTs; (NFR6) 1 MB + 1 byte file → message, no POST. `helpers.test.ts`: `buildTree`, upload size check. Nav: add a case in an existing app-shell test or a new `client/src/components/app-shell/nav.test.ts` asserting the WORKSPACE group has `context` with `/repos/:repoId/context` (AC2).
- **Done when:** `cd client && npx -y pnpm@10 vitest run 'src/app/repos/[repoId]/context' src/components/app-shell` · `npx eslint 'src/app/repos/[repoId]/context' src/vendor/ui/nav.ts`

### S12. Shared context document list — package: client · depends on: S10 · stream: W3
- **Covers:** AC17, AC19, AC22, AC23 (+ E14, NFR7, UT1)
- **Files:** `client/src/components/context-doc-list/{ContextDocList.tsx,helpers.ts,helpers.test.ts,styles.ts,types.ts,index.ts,ContextDocList.test.tsx}` (new)
- **Change:** presentational list used by the agent and skill tabs (2 routes → `components/`, P2). Props: `rows: ContextDocRow[]` (`{ path, type, tokens, attached, readOnly, via?: string, state }`), `repoId` (for preview), `onChange(paths: string[])` (ordered attached paths), `labels` (all translated strings, C20). Renders filter input "Filter documents…" (AC22: path contains, case-insensitive; reorder disabled while filtered, E14), rows with drag handle (drag + Alt+↑/↓ keyboard alternative, NFR7), `Checkbox` (Space), path, type badge with text (not colour only), token size, state warning (`outside_roots` / `missing`), **Preview** button opening a `Modal` with `Markdown` of `useContextDoc(repoId, path)` (AC23). Helpers (pure): `orderRows(listingDocs, attached, inherited)` (AC19: attached in saved order → inherited → rest by path; attached paths missing from the listing are kept as rows), `moveAttached`, `toggleAttached`, `filterRows`, `attachedPaths(rows)`.
- **Skills to apply:** frontend-ui-architecture, react-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C19, C20, C24, C25, C26
- **Tests:** `helpers.test.ts`: (AC19) order and counts; move/toggle keep read-only rows out of the payload. `ContextDocList.test.tsx`: (AC17) row shows checkbox, path, type badge, Preview, handle; (AC22/E14) typing in filter hides rows and disables the handles; (AC23) Preview opens the modal with rendered Markdown (mocked fetch); (NFR7) Space toggles, Alt+ArrowDown on a handle calls `onChange` with the moved order.
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/components/context-doc-list` · `npx eslint src/components/context-doc-list`

### S13. Agent editor Context tab — package: client · depends on: S12 · stream: W3
- **Covers:** AC17, AC18, AC19, AC20, AC21, AC22, AC23, AC24, AC38, AC39 (+ E2, E6, E7, E8, E11, E15, NFR7)
- **Files:** `client/src/app/agents/[id]/_components/AgentEditor/AgentEditor.tsx`, `constants.ts` (changed); `…/AgentEditor/_components/ContextTab/{ContextTab.tsx,helpers.ts,helpers.test.ts,constants.ts,styles.ts,index.ts,ContextTab.test.tsx}` (new); `client/messages/en/agents.json` (changed)
- **Change:** add `{ key: "context", labelKey: "editor.tabs.context", icon: "FileText" }` after `skills` in `TABS` and render `ContextTab` for `tab === "context"`. `ContextTab`: active repo from `useRepo()` (`lib/repo-context.tsx`); `useContextListing(repoId)` + `useAgentContext(agentId, repoId)`; `not_ready` → "Repository is not ready yet" (AC38); builds rows (own attached, inherited read-only "via <skill name>", rest), passes translated labels to `ContextDocList`; on change → `useSetAgentContext` with `{ repo_id, paths }` (AC18; rollback + error toast, E11); counter "N of M attached" (AC19); total = `helpers.totalTokens(listing, own, inherited)` summing tokens of unique paths (AC20, AC21, E6); `LARGE_CONTEXT_TOKENS = 20_000` in `constants.ts` → warning icon + "Large context — every run sends these tokens" when the total is above it, nothing disabled (AC39); fixed hint "Injected as an untrusted block (## Project context) into every run. Order matters — earlier docs appear earlier." (AC24).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C19, C20, C24, C25, C26
- **Tests:** `helpers.test.ts`: (AC20/AC21/E6) a path both own and inherited counted once; (AC39) 20 000 → no warning, 20 001 → warning. `ContextTab.test.tsx`: (AC17) tab present after Skills; (AC18) ticking a row PUTs ordered paths for the active repo; (AC21/E15) inherited row checked, disabled, "via Security rules"; (AC24) hint shown; (AC39) warning text when large; (AC38) not-ready text; (E8) "outside context roots" warning for an attached path with `state: outside_roots`.
- **Done when:** `cd client && npx -y pnpm@10 vitest run 'src/app/agents/[id]/_components/AgentEditor'` · `npx eslint 'src/app/agents/[id]/_components/AgentEditor'`

### S14. Skill editor Context tab — package: client · depends on: S12 · stream: W3
- **Covers:** AC25, AC26, AC27, AC38 (+ AC28 display side, E2)
- **Files:** `client/src/app/skills/_components/SkillPanel/SkillPanel.tsx`, `constants.ts` (changed); `…/SkillPanel/_components/ContextTab/{ContextTab.tsx,helpers.ts,helpers.test.ts,styles.ts,index.ts,ContextTab.test.tsx}` (new); `client/messages/en/skills.json` (changed)
- **Change:** add `{ key: "context", labelKey: "panel.tabs.context", icon: "FileText", needsSkill: true }` to `PANEL_TABS` and render the tab for a saved skill. `ContextTab`: section title **Project context to use**, hint "Any agent using this skill inherits these documents.", "N attached" counter (AC26), `ContextDocList` with the same behaviour (AC25), save through `useSetSkillContext`, not-ready text (AC38), **Serializes as** preview = `helpers.serializeAs(paths)` → `## Project specifications` followed by one `- <path>` line per attached path in order (AC27, exact list format assumed).
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C19, C20, C24, C25, C26
- **Tests:** `helpers.test.ts`: (AC27) serialization order. `ContextTab.test.tsx`: (AC25) tick → PUT `/skills/:id/context` with repo_id + paths; (AC26) hint + counter; (AC27) preview text updates after reorder; (AC38) not-ready text.
- **Done when:** `cd client && npx -y pnpm@10 vitest run src/app/skills/_components/SkillPanel` · `npx eslint src/app/skills/_components/SkillPanel`

### S15. Run trace: specs read, tokens, origin, skipped, block title — package: client · depends on: S1 · stream: W3
- **Covers:** AC33, AC34, AC35, AC36 (+ E4)
- **Files:** `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/_components/TraceBody/TraceBody.tsx`, `RunTraceDrawer/helpers.ts`, `RunTraceDrawer/helpers.test.ts`, `RunTraceDrawer/constants.ts`, `RunTraceDrawer/RunTraceDrawer.test.tsx` (changed); `client/messages/en/runs.json` (changed)
- **Change:** **Specs read** row: when `trace.project_context` exists, each read path with `{tokens} tokens · agent` or `via <skill>` and the total; otherwise the existing `specs_read` list / "none" (AC33, AC34; old traces still render). New row **Skipped** listing `path — reason` from `project_context.skipped` (AC36), reason text from a `SKIP_REASONS` constant + `runs.trace.skipReasons.*` keys for every `ContextSkipReason` value (C23). Prompt assembly: relabel `trace.prompt.specs` to "Project context — attached specs (untrusted)" and show the total tokens like `skillsTokens` (AC35; `PromptBlock` already gives expand + fullscreen of `prompt_assembly.specs`, which is the exact sent text incl. delimiters). Formatting logic in `helpers.ts`.
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices, react-testing-library, typescript-expert
- **Rules that must hold:** C19, C23, C24, C25
- **Tests:** `RunTraceDrawer.test.tsx`: (AC33) paths in order, "none" without docs; (AC34) tokens + "via Security rules" + total; (AC35) block title text and fullscreen shows the text with `<untrusted source="project-context:…">`; (AC36/E4) skipped row "docs/old.md — not found at PR head"; a legacy trace without `project_context` still renders. `helpers.test.ts`: origin label and reason mapping.
- **Done when:** `cd client && npx -y pnpm@10 vitest run 'src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer'` · `npx eslint 'src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer'`

### Contracts & migrations
- `contracts/project-context.ts` (new), `contracts/trace.ts`, `adapters.ts`, `index.ts` → both `vendor/shared` copies (S1), checked by `scripts/check-contracts.sh` at the join point.
- Migration `0018_*` (S3): pure add of 3 tables → `pnpm db:generate`, then `pnpm db:migrate` on the dev DB (no backfill; no contract phase). Never `docker compose down -v`.

### Verification
Runs once at the join point (multi-agent) or after S15 (single-agent).
| Package | Commands (in this order) |
|---------|--------------------------|
| repo root | `./scripts/check-contracts.sh` |
| reviewer-core | `npm run typecheck` · `npm test` · `npx eslint .` · `npx tsc --noEmit` on the changed test files via a throwaway tsconfig including `test/` (C18) · then server `pnpm typecheck` |
| server | `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` (includes `test/architecture.test.ts`) · `npx eslint .` · `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run .it.test` (DB code changed) · `pnpm db:migrate` on the dev DB |
| client | `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .` · open `/repos/<id>/context`, an agent's Context tab and a run trace in the browser once (a runtime `@devdigest/shared` import passes tsc but 500s in Next dev — client INSIGHTS 2026-11-20) |

### AC coverage
| AC | Steps | Test that proves it (file › case) |
|----|-------|-----------------------------------|
| AC1 | S1, S6, S7, S8, S10, S11 | `client/…/context/_components/ProjectContextView/ProjectContextView.test.tsx` › tree groups by folder; `server/test/project-context.it.test.ts` › GET listing |
| AC2 | S11 | `client/src/components/app-shell/nav.test.ts` › WORKSPACE has Project Context |
| AC3 | S6, S8, S10, S11 | `ProjectContextView.test.tsx` › preview title = path, Markdown rendered |
| AC4 | S6, S7, S8, S11 | `server/test/project-context-service.test.ts` › used_by counts; `ProjectContextView.test.tsx` › "Used by N agents · M skills" |
| AC5 | S5, S11 | `server/test/project-context-policies.test.ts` › docType table |
| AC6 | S11 | `ProjectContextView.test.tsx` › empty state with roots and 3 actions |
| AC7 | S6, S8, S10, S11 | `ProjectContextView.test.tsx` › Refresh updates the list; `project-context-service.test.ts` › refresh picks up a new file |
| AC8 | S6, S11 | `ProjectContextView.test.tsx` › footer count + last scan |
| AC9 | S3, S6, S8, S11 | `server/test/project-context.it.test.ts` › PUT roots narrows listing |
| AC10 | S5, S6 | `project-context-policies.test.ts` › default `**/*.md` incl. hidden, excl. `.git`/`node_modules` |
| AC11 | S5, S6, S8, S11 | `project-context.it.test.ts` › `[]` → 422 and old roots kept; `ProjectContextView.test.tsx` › invalid pattern error on its row |
| AC12 | S6, S7, S8, S11 | `NewDocModal.test.tsx` › POST payload; `project-context.it.test.ts` › POST doc 201 |
| AC13 | S6, S7, S8, S11 | `UploadDocsModal.test.tsx` › two files → two POSTs |
| AC14 | S6, S7, S8, S11 | `NewDocModal.test.tsx` › 409 → confirm → overwrite; `project-context-working-tree.test.ts` › `wx` refuses existing |
| AC15 | S5, S6, S8, S11 | `project-context-policies.test.ts` › write target reasons; `project-context.it.test.ts` › `a.txt` → 422 |
| AC16 | S4, S6, S11 | `project-context-service.test.ts` › path absent at HEAD → uncommitted; `ProjectContextView.test.tsx` › badge + hint |
| AC17 | S12, S13 | `AgentEditor/_components/ContextTab/ContextTab.test.tsx` › tab after Skills; `ContextDocList.test.tsx` › row parts |
| AC18 | S3, S6, S8, S10, S13 | `ContextTab.test.tsx` (agent) › tick PUTs ordered paths; `project-context.it.test.ts` › last write wins, repo B empty |
| AC19 | S6, S12 | `components/context-doc-list/helpers.test.ts` › order + counter |
| AC20 | S6, S13 | `AgentEditor/…/ContextTab/helpers.test.ts` › total tokens |
| AC21 | S6, S13 | `ContextTab.test.tsx` (agent) › inherited row read-only "via <skill>"; `helpers.test.ts` › counted once |
| AC22 | S12 | `ContextDocList.test.tsx` › filter hides rows and disables reorder |
| AC23 | S12 | `ContextDocList.test.tsx` › Preview opens modal |
| AC24 | S13 | `ContextTab.test.tsx` (agent) › hint text |
| AC25 | S3, S6, S8, S10, S14 | `SkillPanel/_components/ContextTab/ContextTab.test.tsx` › tick PUTs skill context |
| AC26 | S14 | `SkillPanel/…/ContextTab.test.tsx` › hint + "N attached" |
| AC27 | S14 | `SkillPanel/…/ContextTab/helpers.test.ts` › serializeAs order |
| AC28 | S5, S6 | `project-context-service.test.ts` › inherited only from skills enabled globally and on the link |
| AC29 | S5, S6, S9 | `project-context-service.test.ts` › run resolution order own → skills, each path once; `run-project-context.test.ts` › docs reach the prompt |
| AC30 | S5, S6, S9 | `project-context-service.test.ts` › every skip reason, run continues |
| AC31 | S2, S9 | `reviewer-core/test/prompt.test.ts` › each doc wrapped with its path label under `## Project context` |
| AC32 | S2, S9 | `reviewer-core/test/prompt.test.ts` › no docs → no section, byte-identical |
| AC33 | S9, S15 | `RunTraceDrawer.test.tsx` › Specs read in prompt order / "none"; `run-project-context.test.ts` › specs_read order |
| AC34 | S9, S15 | `run-project-context.test.ts` › per-doc tokens, origin, total; `RunTraceDrawer.test.tsx` › tokens + via + total |
| AC35 | S15 | `RunTraceDrawer.test.tsx` › block title and fullscreen exact text |
| AC36 | S9, S15 | `RunTraceDrawer.test.tsx` › skipped row with reason; `run-project-context.test.ts` › skipped recorded |
| AC37 | S2 | `reviewer-core/test/prompt.test.ts` › PROJECT_CONTEXT_RULE present once |
| AC38 | S6, S8, S11, S13, S14 | `project-context-service.test.ts` › not_ready, attachments unchanged; `ProjectContextView.test.tsx` › "Repository is not ready yet" |
| AC39 | S13 | `AgentEditor/…/ContextTab/helpers.test.ts` › 20 000 / 20 001 boundary; `ContextTab.test.tsx` › warning text |

NFR / UT: NFR1 (S6 token cache; manual timing at the join point on a repo with ~500 docs), NFR2 (S2 `run.test.ts`, S9), NFR3 (S6, S9 tests), NFR4 (S6 concurrency test), NFR5 (S5, S7 tests), NFR6 (S6, S8, S11 tests), NFR7 (S12 test), NFR8 (S9 test), NFR9 (S2 test), UT1 (S2, S11 tests), UT2 (S5, S7 tests), UT3 (S5, S7, S8 tests).

## 6. Execution mode
To confirm with the user (Q1). Recommended: **multi-agent**. Size L, three packages; after the shared contract + reviewer-core stream, the server and the client touch no common files and can run in parallel (root INSIGHTS 2026-12-04: one implementer per package/stream keeps context small).

| Stream | Steps | Agent | Packages / files owned | Depends on | Runs in parallel with |
|--------|-------|-------|------------------------|------------|-----------------------|
| W1 | S1–S2 | implementer | `server/src/vendor/shared/**`, `client/src/vendor/shared/**`, `reviewer-core/**` | — | — (first) |
| W2 | S3–S9 | implementer | `server/src/db/**`, `server/src/adapters/git/simple-git.ts`, `server/src/adapters/mocks.ts`, `server/src/modules/project-context/**`, `server/src/modules/reviews/**`, `server/src/modules/index.ts`, `server/src/platform/{container,errors}.ts`, `server/test/{git-entry-kinds,project-context-*,run-project-context}.test.ts`, `server/test/project-context.it.test.ts` | W1 | W3 |
| W3 | S10–S15 | implementer | `client/src/lib/hooks/{project-context.ts,project-context.test.tsx,core.ts,query-keys.test.ts}`, `client/src/vendor/ui/nav.ts`, `client/src/app/repos/[repoId]/context/**`, `client/src/components/context-doc-list/**`, `client/src/components/app-shell/nav.test.ts`, `client/src/app/agents/[id]/_components/AgentEditor/**`, `client/src/app/skills/_components/SkillPanel/**`, `client/src/app/repos/[repoId]/pulls/[number]/_components/RunTraceDrawer/**`, `client/messages/en/{context,agents,skills,runs}.json` | W1 | W2 |

Join point: after ALL streams report DONE — the full Verification table runs once, here and nowhere earlier.
Then: plan-verifier and architecture-reviewer in parallel (read-only); test-writer gap-fill only after the join point.

If the user picks **single-agent**: one implementer runs S1–S15 in order, every stream is W1, and the Verification table runs after S15.

## 7. Risks & open points
- **Q1** Execution mode — options: A) multi-agent (W1 → W2 ∥ W3) B) single-agent (S1–S15 in order) — recommended: A, because server and client are independent after S1–S2 and the feature is large. Blocking: the plan stays `draft` until it is chosen.
- **R1** `SimpleGitClient.sync` runs `git reset --hard origin/<branch>` on repo refresh: it keeps untracked files created in DevDigest but wipes an overwrite of a tracked file (AC14 "replace"). Mitigation: the uncommitted badge/hint already tell the user to commit; the doc-writer should mention this in the feature docs. Not changed here.
- **R2** Clones are shallow (`CLONE_DEPTH`); if the PR head commit is not in the clone, `fetchPullHead` goes to the network and can exceed NFR4's 500 ms. Usually the head is already present (the diff loader and intent read `headSha` earlier in the same run). Mitigation: one fetch per run at most, then `head_unavailable` skips.
- **R3** `MockGitClient` must implement the new `GitClient.entryKindsAt`. Verified: the only implementations are `SimpleGitClient` (`adapters/git/simple-git.ts`) and `MockGitClient` (`adapters/mocks.ts`); tests under `server/test/` use `MockGitClient`, and `mcp/` / `e2e/` have none. Low risk.
- **R4** In map-reduce mode the project-context block is sent with every chunk (like skills), so large attachments multiply input tokens. Accepted by the spec's "no cap" Non-goal; the trace and AC39 warning make it visible.
- **R5** Closed: `git` is available in CI (`server-unit.yml` already runs `test/git-adapter-safety.test.ts`, which calls real `git`).
- **R6** In-memory scan snapshot: after a server restart `scanned_at` reflects the first new scan, and a clone resync is not seen until **Refresh** (or a write/roots change). Acceptable for AC7/AC8.
- **R7** Closed (checked after planning, 2026-12-04): `vendor/shared/index.ts` re-exports each contract file with `export * from './contracts/<name>.js';`, so S1 adds `export * from './contracts/project-context.js';`; `schema/context.ts` can import `agents`/`skills` with no cycle (S3); skill links are saved by delete-then-insert through `AgentsUnitOfWork` (S7).
- Not in this plan: requirements (spec-creator) · architecture and security review (separate agents) · README updates (`server/README.md` API map + "Review context", `client/README.md` route map, reviewer-core README Public API beyond the export line) — doc-writer after implementation · removing the unused `SpecFile`/`IndexStatus` contracts · e2e browser flows · the design's Edit, Coverage, Run Review / Run on evals (spec Non-goals).

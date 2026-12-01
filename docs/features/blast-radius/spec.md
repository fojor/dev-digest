# Blast Radius — spec & implementation plan

Status: implemented (lab-04; verified 2026-12-01: architecture-reviewer PASS, plan-verifier no NOT MET, live checks on fojor/dev-digest PRs #5, #4 and throwaway #6) · Size: L (3 packages: a new server onion module with 2 routes, a small repo-intel fix, 2 contract changes, a GitHub adapter method, a client card with tree, graph and history sub-components, and an MCP tool rewrite) · Packages: server, client, mcp · Branch: lab-04 · Base commit: 0d4a994 · Date: 2026-12-01

## 1. Problem

Reviewers cannot see what else in the repo a PR can break. repo-intel already computes the data when a repo is cloned: symbols, resolved references, file rank and per-file facts (endpoints and crons). The facade exposes it as `repoIntel.getBlastRadius(repoId, changedFiles)` (`server/src/modules/repo-intel/blast.ts`). Nothing serves it to users yet:

- No route returns a blast radius. `server/src/modules/index.ts` has no `blast` module, and the repo-intel README lists `getBlastRadius` as "used by L04", which is not built.
- The PR page Overview tab (`client/src/app/repos/[repoId]/pulls/[number]/_components/OverviewTab/OverviewTab.tsx`) shows only the IntentCard and the PR description. `client/messages/en/blast.json` has labels, but no component uses them.
- The MCP tool `get_blast_radius` is a stub (`mcp/src/tools/get-blast-radius.ts`). It always returns `isError` with the `blast_radius` condition from `mcp/src/errors.ts`, and `mcp/src/instructions.ts` says it is "not implemented yet".
- The `BlastRadius` contract exists in `server/src/vendor/shared/contracts/brief.ts` (and the byte-identical client copy), but it cannot say whether the map is complete. An unindexed repo would look like "no impact".
- Facade bug: the persistent path ends with `callers.slice(0, MAX_CALLERS_PER_SYMBOL)` (`blast.ts:196`). That caps **all** callers at 20 in total, although `constants.ts` documents the limit as "Caller fan-out cap per changed symbol".
- `PrHistory` / `PrHistoryItem` exist in `brief.ts` but have no data source. `GitHubClient` (`server/src/vendor/shared/adapters.ts`) has no method that lists merged PRs touching a path.

## 2. Goal

| # | Surface | Where | Shows |
|---|---------|-------|-------|
| 1 | Route `GET /pulls/:id/blast` | new server module `server/src/modules/blast/` | Changed symbols, callers grouped per symbol (file:line + caller name), endpoints and crons per symbol, counts, a deterministic summary, `degraded` + `reason`. Read from the ready index, called once per request. No LLM, no clone parsing. |
| 2 | "Blast radius" card | PR page → Overview tab, right column of a two-column row next to the IntentCard | Stats row (symbols, callers, endpoints, crons). Tree view by default: collapsible symbols, first one open, callers link to GitHub at the exact line, endpoint chips and cron chips in separate rows. A Graph view behind a Tree/Graph toggle. An incomplete-index badge with the reason and a Resync button. Clear text instead of an empty map. |
| 3 | MCP tool `get_blast_radius(repo, pr_number)` | `mcp/` | The same map as the UI, as compact JSON from the same route. `readOnlyHint: true`. |
| 4 | Phase 2: "Prior PRs touching these files" | Route `GET /pulls/:id/history` + an accordion inside the card | Merged PRs that touched the changed files: number, title, author, merge date, overlapping files, and a short excerpt of the PR body. Deterministic, read from GitHub, no LLM. |

Out of scope: transitive (BFS) callers beyond what the facade returns today. Re-indexing or re-parsing on request. A blast radius for arbitrary file lists that are not a PR (the MCP `changed_files` argument is dropped). Prior-PR history in the MCP tool. Risks and Review-focus blocks of the prototype's Brief card. e2e flows. Light-theme visual QA beyond token use.

## 3. Decisions (agreed)

Open points closed with the user on 2026-12-01: test-file filter (row "Test-file filter"), contract extension, MCP args `{repo, pr_number}`, Prior PRs in this PR as the last phase, two-column Overview layout, and the design reference kept inside this spec (§7 "Design reference").

| Topic | Decision |
|-------|----------|
| Module | New onion module `server/src/modules/blast/` (domain / application / infrastructure / http + `index.ts`), registered in `modules/index.ts`. It reaches repo-intel only through lambdas wired in its `index.ts` (same pattern as `conventions/index.ts`). It never imports the `repo-intel` folder. |
| Index access | The service first reads `getIndexState(repoId)` (one row), then calls `getBlastRadius(repoId, files)` **at most once**, and only when the flag is on and the index status is `full` or `partial`. Otherwise it returns an empty degraded map and never touches the clone. Reason: the facade's fallback is a ripgrep re-scan of the clone (`blast.ts` fallback), which breaks "read the ready index, don't re-parse". |
| Degraded reason | `flag_off` when `REPO_INTEL_ENABLED` is off. `index_failed` for status `failed` (or the state's `degradedReason`). The state's `degradedReason`, or `no_data`, for status `degraded`, which covers a missing row and `repo_too_large`. `index_partial` for status `partial`: the data is shown plus the badge. When the facade itself returns `degraded`, its `reason` wins over `null`. The facade never sets `index_partial` (the persistent path returns `degraded: false` for partial), so the domain policy derives it. |
| Contract shape | **Extend, don't wrap.** New `PrBlastRadius = BlastRadius.extend({...})` in `contracts/brief.ts`. `BlastRadius`, `DownstreamImpact` and `PrBrief` stay unchanged. The route's response schema is `PrBlastRadius`, so the serializer validates every response against the BlastRadius fields plus the extension. Both vendor copies are updated with `cp`, and `scripts/check-contracts.sh` must pass. |
| Extension fields | `pr_id`, `stats {symbols, callers, endpoints, crons}`, `degraded`, `reason` (nullable enum), `indexed_sha` (nullable), `max_callers_per_symbol`, `facts_by_file` (endpoints and crons per **caller** file, for graph edges). |
| Grouping | Domain policy `groupDownstream`. Flat callers are grouped by `viaSymbol`. A caller whose file declares a changed symbol of the same name is dropped (defensive: the declaring file never shows as its own caller). Callers are deduped by file + line + name. Endpoints and crons per group are the union of `factsByFile[caller.file]`, in first-seen order. Symbols are sorted by max caller rank desc, then caller count desc, then name. Callers within a symbol are sorted by rank desc, then file, then line. Symbols without callers appear only in `changed_symbols`, not in `downstream`. |
| Test-file filter | **Agreed with the user.** `groupDownstream` drops every caller whose file path has a `test/` segment (`/(^|\/)test\//`) or ends with `.test.ts` / `.test.tsx` (`/\.test\.tsx?$/`, this also covers `.it.test.ts`; `.test.tsx` added with the user on 2026-12-01 after client component tests showed up as callers on the live stack), **before** dedup, the cap guard and endpoint/cron attribution. So endpoints and crons extracted from test files never reach a group, and `stats` count only the remaining callers. The filter is a pure predicate `isTestPath(path)` in `blast/domain/policies.ts`; nothing else in the index is re-analysed. `changed_symbols` is not filtered. Reason: the live index of `fojor/dev-digest` lists test files as endpoint sources (`server/test/*.test.ts`) and its only crons come from test fixtures. |
| Limits | `MAX_CALLERS_PER_SYMBOL` stays the single source in `repo-intel/constants.ts`. Fix the facade to cap **per symbol**, and add `maxCallersPerSymbol` to `BlastResult` so the number reaches the response (`max_callers_per_symbol`) and the UI ("showing top N by rank"). Nothing is hard-coded in the client or the blast module. `BFS_DEPTH` is not used by the blast path today and is not claimed in the UI. |
| Summary | Deterministic English string from the counts, made in the domain (`"2 changed symbols → 14 callers, 3 endpoints, 1 cron"`, plus `" (index partial)"` when degraded with data). The UI does not render `summary`: it builds its own i18n text from `stats`. MCP returns `summary`. |
| Caller links | `githubBlobUrl(repoFullName, indexed_sha ?? headSha, file, line)`. Line numbers come from the index at `lastIndexedSha`, so linking that commit opens exactly the indexed line, even when the PR head moved the code. |
| Caller row | `file:line` mono link, followed by the caller's enclosing function name, muted. The name helps the demo step "open a caller and show it uses the changed function". |
| Resync | The card reuses `useResyncRepoIntel(repoId)` and `useRepoIntelStatus(repoId, poll)` from `lib/hooks/repo-intel.ts`. After the 202 it polls the index state until `updatedAt` / `lastIndexedSha` changes, then invalidates the blast query. The button is hidden for `flag_off`, because a resync cannot help there. |
| Graph | Pure SVG, no new library. Three columns: changed symbols (accent border) → callers by function name (border-strong) → endpoints (accent border). Cubic bezier edges: symbol→caller from `downstream`, caller→endpoint from `facts_by_file[caller.file]`. So the edges are real and not drawn the way the prototype fakes them. At most 12 nodes per column plus a "+N more" node. Labels are truncated to 16 chars with "…". Scrolls horizontally. Legend below. |
| Default view | Tree. View state is local component state (assumed — the prototype keeps it local; no URL param needed). |
| MCP args | `{repo, pr_number}`, both required. `changed_files` is removed (the stub-era argument): the route is PR-keyed, so "the same map as the UI" needs a PR. An unknown PR gives the resolver's existing `pr_not_found` message with the known PR numbers. |
| MCP result | Success even when degraded. It carries `degraded`, `reason` and a `hint` ("index is <reason>, the map may be incomplete. Next: resync the repo in the DevDigest UI"), so the model does not read the result as "no impact". Errors only for transport, not found or contract mismatch. The `blast_radius` condition is removed from `errors.ts`. |
| History source (phase 2) | One GitHub **GraphQL** call through a new `GitHubClient.listMergedPullsForPaths(repo, paths, perPath)`. It reads the default-branch `history(path:)` for up to 10 changed paths (aliases `p0…p9`, paths passed as GraphQL variables) and returns `associatedPullRequests` for each commit. The domain merges by PR number, keeps only merged PRs that are not the current one, unions `files_overlap`, sorts by `merged_at` desc and caps at 5. Rejected: REST `listCommits` + `listPullRequestsAssociatedWithCommit` (up to ~40 calls), and local `git log` (number parsing depends on merge style; the user asked for GitHub). |
| History `notes` | First non-empty paragraph of the PR body. HTML comments, images and HTML tags are stripped and whitespace is collapsed. Max 240 chars, ending with "…". Empty string when there is no body. Rendered as plain text, with lite inline `code` / **bold** segments built by a pure helper (no `dangerouslySetInnerHTML`). Reason: the field is required in `PrHistoryItem`, and the description is the cheapest deterministic "why it matters" text. |
| History errors | Missing token → existing `ConfigError`. GitHub failure → the adapter's `ExternalServiceError`. The accordion shows an inline error line. The blast map is unaffected (separate query). |
| Placement | `BlastRadiusCard` lives in the PR route's `_components/` (one consumer). OverviewTab receives `repoId`, `repoFullName` and `headSha` from `PrDetailView`. **Layout (agreed):** IntentCard and BlastRadiusCard sit in a two-column grid (`1fr 1fr`, gap 16, as in the prototype's Brief card); the PR description goes below at full width. Below the client's narrow breakpoint the grid collapses to one column (IntentCard first). **Height (agreed 2026-12-01):** in two columns both cards stretch to the row height, so they always end level: the row is as tall as the IntentCard, but at least 480px (a short IntentCard stretches); the Blast radius cell adds no height of its own; the label, stats and Tree/Graph toggle stay fixed at the top, the "Prior PRs touching these files" accordion stays pinned at the bottom, and only the symbol map (tree / graph / state text) scrolls between them. Opening Prior PRs freezes the map at its current height and grows the Blast radius card by the list's height, at most by the map's own height — a longer list scrolls inside (PR Intent keeps its height); closing it restores equal heights. In one column the card is 480px high and scrolls the same way. |
| Logging | The services are module-local (not shared like intentService), so `index.ts` builds them with `app.log`, as conventions does. One info line per read: `{ blastRead: { prId, repoId, source: 'index' | 'skipped', indexStatus, files, symbols, callers, endpoints, crons, degraded, reason, durationMs } }`. |
| `c.config.repoIntelEnabled` | Read in `blast/index.ts` from the container (assumed accessible — the container already reads `this.config.repoIntelEnabled`. If `config` is private, add a read-only getter in `container.ts`). |

## 4. Behaviour

### 4.1 `GET /pulls/:id/blast`
- Input: PR uuid (`IdParams`). The PR must belong to the caller's workspace, otherwise `PullNotFound` → 404 `pull_not_found`.
- Changed files are the PR's stored `pr_files.path`, all of them (pagination is fixed, see server INSIGHTS 2026-11-30).
- Flow: find the PR → files → `indexState(repoId)` → gate (§3) → at most one `blast(repoId, files)` → `groupDownstream` → `stats` + `summary` → presenter → `PrBlastRadius`.
- Empty file list → no facade call; `degraded: false`, empty arrays.
- Gate closed → `changed_symbols: []`, `downstream: []`, `degraded: true`, `reason` set, `indexed_sha` null when the state has none.
- The service never throws because of repo-intel: the facade never throws, and index-state always works.
- The blast module never calls an LLM, the git adapter or the clone. Its deps type has no such members.

### 4.2 Stats
- `symbols` = `changed_symbols.length`. `callers` = sum of `downstream[].callers.length`. `endpoints` = distinct endpoints over all groups. `crons` = distinct crons over all groups.

### 4.3 Card states (client)
Checked in this order (early returns sharing the card layout):
1. `loading` → skeleton rows.
2. `error` → an inline error text and a Retry button.
3. `unavailable`: `degraded` and no changed symbols → the degraded badge with the reason, the text "The repo index isn't ready, so the blast radius can't be shown", and Resync (unless `flag_off`).
4. `noSymbols`: not degraded and no changed symbols → "No symbols are declared in the changed files."
5. `noDownstream`: there are symbols but no groups → the stats row plus the existing `noDownstream` text ("{count} changed symbol(s), no downstream callers found.").
6. `data` → stats row + toggle + tree or graph.

In 5 and 6, a degraded result (`index_partial`) also shows the badge and Resync.

### 4.4 Tree
- One header button per group, with `aria-expanded`. Chevron (rotates 90° when open), accent `Code` icon, mono bold `name()` (parentheses only for kind function/method), and a right-aligned muted caller count. An open row has the `bg-hover` background and radius 6.
- The first group is open by default; the others are closed. Clicking toggles one group.
- The body shows caller rows: connector line + tick, `CornerDownRight` icon, `MonoLink` `file:line` with `href` (new tab), and the muted caller name. A muted "Showing top {count} callers by rank" line appears when `callers.length >= max_callers_per_symbol`. Then a wrap row of endpoint chips (Globe, accent-text on accent-bg, mono), then a separate wrap row of cron chips (Clock, warn on warn-bg, mono).

### 4.5 Graph
- §3 layout. `role="img"` plus `aria-label` from `graph.ariaLabel`. With no groups it shows `graph.empty`.

### 4.6 Degraded badge and Resync
- Badge: `AlertTriangle` icon, warn colour, text "Index incomplete · {reason}". Unknown reason codes fall back to `no_data` text (known-reasons list + i18n keys added together; client INSIGHTS 2026-11-28).
- Resync → `POST /repos/:id/resync`. While pending or polling, the button is disabled and reads "Re-indexing…". When the index row changes, the blast query is refetched. If the row does not change within 120 s, polling stops and the button comes back.

### 4.7 Prior PRs (phase 2)
- An accordion under a 1px divider. The header button shows the History icon, the title, a count badge (or "…" while loading) and a chevron that rotates 180°. Closed by default.
- Rows form a timeline (dot + line): `#N` mono accent link to the PR on GitHub, bold title, Avatar + author · merge date, then the notes segments.
- Empty → "No merged PRs touched these files." Error → an inline message.
- The route takes the 10 changed files with the most changes (additions + deletions desc) and asks for 10 commits per path. It drops the current PR number and unmerged PRs, then caps the list at 5.

### 4.8 MCP `get_blast_radius`
- Resolves `repo` → repo id and `pr_number` → PR uuid with `resolver.withPull`, then calls `GET /pulls/:id/blast`. The response is parsed with `PrBlastRadius`; a mismatch → `ContractMismatch`.
- Result: `{repo, pr_number, summary, stats, degraded, reason, indexed_sha, changed_symbols: [{name,file,kind}] (max 50, plus changed_symbols_total when capped), downstream: <as the API>, hint?}`. `facts_by_file` is omitted.
- A 30k-char budget drops trailing `downstream` entries (lowest rank) and sets `truncated: true` and `downstream_total`.
- Hints: degraded → `"Index is <reason>; the map may be incomplete. Next: resync the repo in the DevDigest UI, then retry."`. No groups and not degraded → `"No callers of the changed symbols were found in the index."`.

## 5. API

| Method | Path | Request | Response | Errors |
|--------|------|---------|----------|--------|
| GET | `/pulls/:id/blast` | `id` uuid | `PrBlastRadius` | 404 `pull_not_found` · 422 `validation_error` · 500 when serialization fails |
| GET | `/pulls/:id/history` (phase 2) | `id` uuid | `PrHistory` (existing) | 404 `pull_not_found` · `config_error` (no GitHub token) · `external_service_error` (GitHub down) · 422 |

Contract additions (`server/src/vendor/shared/contracts/brief.ts`, then `cp` to `client/src/vendor/shared/contracts/brief.ts`):

```ts
export const BlastDegradedReason = z.enum(['flag_off', 'index_failed', 'index_partial', 'repo_too_large', 'no_data']);
export const BlastStats = z.object({ symbols: z.number().int(), callers: z.number().int(), endpoints: z.number().int(), crons: z.number().int() });
export const BlastFileFacts = z.object({ endpoints: z.array(z.string()), crons: z.array(z.string()) });
export const PrBlastRadius = BlastRadius.extend({
  pr_id: z.string(),
  stats: BlastStats,
  degraded: z.boolean(),
  reason: BlastDegradedReason.nullable(),
  indexed_sha: z.string().nullable(),
  max_callers_per_symbol: z.number().int(),
  facts_by_file: z.record(BlastFileFacts),
});
```

The type exports follow the file's pattern. `index.ts` re-exports `brief.ts` already (check, and keep it as is if so).

Port addition (phase 2, `server/src/vendor/shared/adapters.ts` → `cp` to client):

```ts
export interface MergedPullRef { number: number; title: string; author: string; mergedAt: string | null; body: string | null }
export interface PathPullHistory { path: string; pulls: MergedPullRef[] }
// in GitHubClient:
listMergedPullsForPaths(repo: RepoRef, paths: string[], perPath: number): Promise<PathPullHistory[]>;
```

## 6. Acceptance criteria

- **AC1** The Overview tab of the PR page renders a "Blast radius" card (`data-testid="blast-radius-card"`) in the right column of a two-column row with the IntentCard (one column on narrow screens), above the full-width description.
- **AC2** The card's top row shows the counts of changed symbols, callers, endpoints and crons from `stats`, with icons and i18n labels.
- **AC3** Each changed symbol that has callers is a collapsible tree row. Its callers show as `file:line` (plus the caller name), followed by its endpoint chips and then a separate row of cron chips. The first symbol is open and the others are closed. Groups are ordered by rank.
- **AC4** For a test PR changing a shared server helper, the live stack shows ≥2 real (non-test) callers and ≥1 HTTP endpoint under the changed symbol (demo check, §8 Verification).
- **AC5** A caller link's `href` is `https://github.com/<owner>/<repo>/blob/<indexed_sha or head_sha>/<file>#L<line>` and opens in a new tab.
- **AC6** With no callers, the card shows explicit text (`noDownstream` or `noSymbols`), never an empty area.
- **AC7** With an incomplete index (`degraded: true`), a separate badge shows the reason text. With a closed gate, an explanation shows instead of the map. A Resync button (hidden for `flag_off`) calls `POST /repos/:id/resync` and refetches the map when the index row changes.
- **AC8** `get_blast_radius(repo, pr_number)` returns `isError: false` with the same `changed_symbols` (up to the cap), `downstream`, `stats`, `degraded` and `reason` as `GET /pulls/:id/blast` for that PR. An unknown PR returns the `pr_not_found` text with the known numbers. The tool annotation has `readOnlyHint: true`. The description is one sentence of ≤200 chars and each param description is ≤60 chars.
- **AC9** `GET /pulls/:id/blast` makes at most one `getBlastRadius` call and none when the gate is closed. Each request logs one `blastRead` line with `source` and `indexStatus`. The blast module has no LLM, git or clone dependency.
- **AC10** The route response is validated by the `PrBlastRadius` (BlastRadius-extending) schema. An unknown PR returns 404 `pull_not_found`.
- **AC11** Unit tests cover the flat callers → grouped downstream mapping, including declaring-file exclusion, the test-file filter (`test/` segment, `*.test.ts` and `*.test.tsx`; their endpoints/crons are not attributed), dedup, rank order, the per-symbol cap and per-group endpoint/cron attribution.
- **AC12** The facade caps callers **per symbol** at `MAX_CALLERS_PER_SYMBOL` and returns `maxCallersPerSymbol`. The UI reads the limit from the response.
- **AC13** A Tree/Graph segmented toggle (`view.tree` / `view.graph`, `aria-pressed`) switches to an SVG graph with symbol → caller → endpoint columns, real edges and a legend.
- **AC14** Phase 2: a "Prior PRs touching these files" accordion lists up to 5 merged PRs (not the current one) from `GET /pulls/:id/history`. Each shows number, title, author, merge date and a notes excerpt. GitHub errors stay inside the accordion.
- **AC15** All new UI text comes from `client/messages/en/blast.json`. `scripts/check-contracts.sh` passes. The architecture test stays green and no baseline entry is added.

## 7. Design

```
PrDetailView ──props(prId, repoId, repoFullName, headSha)──▶ OverviewTab ──▶ BlastRadiusCard
  BlastRadiusCard ─ usePrBlast(prId) ─▶ lib/hooks/blast.ts ─▶ api.get /pulls/:id/blast
                  ─ useBlastResync(repoId) ─▶ lib/hooks/repo-intel.ts (resync + index-state poll)
                  ─ PriorPrsAccordion ─ usePrHistory(prId) ─▶ /pulls/:id/history

GET /pulls/:id/blast
  http/routes.ts ─ context ─▶ BlastService.forPull(workspaceId, prId)
     ├ BlastRepository.findPull / changedFiles          (infrastructure, Drizzle)
     ├ IndexReader.state(repoId)  ─┐ lambdas in index.ts → c.repoIntel.getIndexState
     ├ gateFor(state, enabled)     │ (domain policy)
     ├ IndexReader.blast(repoId, files) ─┘ → c.repoIntel.getBlastRadius (≤1 call)
     ├ groupDownstream / statsOf / summarize / degradedOf (domain policies)
     └ log(blastRead)
  http/presenter.ts → PrBlastRadius (snake_case)

MCP get_blast_radius ─ resolver.withPull ─▶ api.getBlast(prId) ─▶ format/blast.ts (cap + budget + hint)
```

Why this shape:
- The facade already produces the data, so the module is a thin read model with pure policies. That keeps unit tests mock-free.
- The index-state gate lets the module promise "no re-parse" even though the facade has a ripgrep fallback.
- Extending the contract (rather than wrapping it) keeps `BlastRadius` reusable for the future `PrBrief`, and MCP reuses the exact schema.

Rejected:
- Calling the facade blindly. It may ripgrep the clone.
- Adding `degraded` to `BlastRadius` itself. That changes `PrBrief`.
- Computing groups in the client. Then UI and MCP could diverge.

### Design reference

From the course design prototype (dark theme first; screenshots in the user's request). Map every value to the client's existing tokens/components (`Badge`, `MonoLink`, `SectionLabel`, `Avatar`, icon set); do not hard-code hex.

Tokens (dark / light): `--accent` #3b82f6 / #2563eb · `--accent-text` #93bbfc / #1d4fd0 · `--accent-bg` rgba(59,130,246,.12) / rgba(37,99,235,.08) · `--warn` #f59e0b / #d97706 · `--warn-bg` rgba(245,158,11,.12) / rgba(217,119,6,.10) · `--bg-surface` #141414 / #fafafa · `--bg-elevated` #1c1c1c / #ffffff · `--bg-hover` #242424 / #f2f2f2 · `--border` #2a2a2a / #e6e6e6 · `--border-strong` #3a3a3a / #d4d4d4 · `--text-primary` #ededed / #18181b · `--text-secondary` #999999 / #595964 · `--text-muted` #6a6a6a / #8a8a92.

| Element | Spec |
|---------|------|
| Card | Section label "BLAST RADIUS" (`SectionLabel icon="Workflow"`, uppercase, muted). Inside the Brief-style card; 1px `--border` divider (margin 16px 0) before the Prior PRs accordion. |
| Stats row | Flex, wrap, gap 16, font 12.5, `--text-secondary`. Each item: icon 13px `--text-muted` (`Code`, `CornerDownRight`, `Globe`, `Clock`), number bold 650 `--text-primary` with `tnum`, label. Toggle pushed right (`margin-left: auto`), margin-bottom 10. |
| Tree/Graph toggle | Container `--bg-surface`, 1px `--border`, radius 7, padding 2, gap 2. Buttons padding 3px 10px, font 11.5/600, radius 5, no border, capitalised; active `--bg-elevated` + `--text-primary`, inactive transparent + `--text-muted`. |
| Symbol header | Button row, padding 5px 6px, radius 6, gap 6; open → `--bg-hover`. `ChevronRight` 13px muted, rotates 90° (transition .12s); `Code` 13px `--accent`; mono 12.5/600 `name()`; right-aligned 11px muted "N callers". Groups gap 2. First group open. |
| Caller rows | Body padding 4px 0 8px 14px. Row padding 3px 0, indent 18px per depth, gap 7, font 12.5. Connector: 1px `--border-strong` vertical line at `left: depth*18-10` (ends at 50% on the last row) plus an 8px horizontal tick at 50%. `CornerDownRight` 13px muted, then mono `MonoLink` `file:line`, then the caller name muted. |
| Endpoint chips | Row padding 8px 0 2px 18px, gap 6, wrap. `Badge mono icon="Globe"` `--accent-text` on `--accent-bg`, text `METHOD /path`. |
| Cron chips | Separate row, padding 6px 0 2px 18px, gap 6. `Badge mono icon="Clock"` `--warn` on `--warn-bg`. |
| Graph | SVG, horizontally scrollable. Nodes: rect h 26, rx 6, fill `--bg-elevated`, stroke 1.25; text mono 11px centred, truncated to 15 chars + "…". Changed symbol width 100, stroke `--accent`; callers width 130, stroke `--border-strong`; endpoints width 150, stroke `--accent`. Edges: cubic bezier `M a.x+4,a.y C mid,a.y mid,b.y b.x-4,b.y`, stroke 1.5, `--border-strong` (symbol→caller) / `--border` (caller→endpoint). Legend below: font 11, muted, gap 14, margin-top 8: "● changed symbol ● callers ● endpoints affected". |
| Prior PRs accordion | Border 1px `--border`, radius 7, overflow hidden. Header padding 9px 12px, gap 8, open → `--bg-surface`; `History` 14px muted, title 12.5/600 "Prior PRs touching these files", count `Badge` (`--text-secondary`), `ChevronDown` 15px rotating 180° (.15s). Body border-top, padding 4px 0. Rows padding 10px 14px, gap 12, border-bottom except last. Timeline: dot 8px `--text-muted` with 2px `--bg-elevated` border, 1px `--border` line below (not on last). Line 1: mono 12 `--accent-text` `#N` + title 13/600. Line 2 (margin 4px 0 6px, 11.5 muted): `Avatar` 15px, author · merged date. Notes 12.5/1.5 `--text-secondary`, lite inline `code` / **bold**. Collapsed by default. |
| Overview layout | Two-column grid `1fr 1fr`, gap 16: IntentCard left, Blast radius right; description below full width; single column on narrow screens. |

Sample data for fixtures (prototype): symbols `rateLimit`, `bucketKey` in `src/middleware/ratelimit.ts`; `rateLimit` callers `publicRouter` (src/api/public/index.ts:23), `webhookHandler` (src/api/public/webhooks.ts:45), `healthCheck` (src/api/public/health.ts:11), `app` (src/server.ts:88); endpoints `GET /api/public/items`, `POST /api/public/webhooks`, `GET /api/public/health`; cron `reset-rate-buckets (hourly)`.

### Impact map

| Package | Ring / folder | File | New / Changed | Skills (implementer set) |
|---------|---------------|------|---------------|--------------------------|
| server | vendor/shared | `server/src/vendor/shared/contracts/brief.ts` | Changed | zod, typescript-expert |
| client | vendor/shared (sync) | `client/src/vendor/shared/contracts/brief.ts` | Changed (cp) | zod |
| server | repo-intel facade | `server/src/modules/repo-intel/blast.ts`, `server/src/modules/repo-intel/types.ts` | Changed | onion-architecture, typescript-expert |
| server | domain | `server/src/modules/blast/domain/{types,policies,ports,errors}.ts` | New | onion-architecture, typescript-expert |
| server | application | `server/src/modules/blast/application/blast.service.ts` | New | onion-architecture, typescript-expert |
| server | infrastructure | `server/src/modules/blast/infrastructure/blast.repository.ts` | New | onion-architecture, drizzle-orm-patterns (import trigger), typescript-expert |
| server | http | `server/src/modules/blast/http/{routes,schemas,presenter}.ts` | New | onion-architecture, fastify-best-practices (routes.ts), zod, typescript-expert |
| server | module factory | `server/src/modules/blast/index.ts`, `server/src/modules/index.ts` | New / Changed | onion-architecture, fastify-best-practices (fastify import), typescript-expert |
| server | tests | `server/test/{blast-policies,blast-service,repo-intel-blast-cap}.test.ts`, `server/test/blast.it.test.ts` | New | typescript-expert |
| server (ph.2) | vendor/shared port | `server/src/vendor/shared/adapters.ts` (+ client cp) | Changed | zod (path), typescript-expert |
| server (ph.2) | adapters | `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts` | Changed | onion-architecture, typescript-expert |
| server (ph.2) | domain/application/http | `server/src/modules/blast/domain/history.ts`, `server/src/modules/blast/application/prior-prs.service.ts`, routes/schemas/presenter/index (changed) | New / Changed | onion-architecture, fastify-best-practices, zod, typescript-expert |
| server (ph.2) | tests | `server/test/blast-history.test.ts`, `server/test/github-octokit-history.test.ts` | New | typescript-expert |
| server | docs | `server/README.md` (API map), `server/src/modules/repo-intel/README.md` | Changed | — |
| client | lib/hooks | `client/src/lib/hooks/blast.ts` | New | frontend-ui-architecture, react-best-practices, typescript-expert |
| client | route view | `.../pulls/[number]/_components/PrDetailView/PrDetailView.tsx`, `.../OverviewTab/OverviewTab.tsx` | Changed | frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert |
| client | route _components | `.../_components/BlastRadiusCard/{BlastRadiusCard.tsx,index.ts,helpers.ts,constants.ts,styles.ts,hooks/useBlastResync.ts}` | New | frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert |
| client | nested _components | `.../BlastRadiusCard/_components/{BlastStats,ViewToggle,BlastTree,DegradedNotice,BlastGraph,PriorPrsAccordion}/…` (each `<Name>.tsx`, `index.ts`, `styles.ts`; BlastGraph and PriorPrsAccordion also `helpers.ts`) | New | frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert |
| client | tests | `BlastRadiusCard/helpers.test.ts`, `BlastRadiusCard/BlastRadiusCard.test.tsx`, `BlastGraph/helpers.test.ts`, `PriorPrsAccordion/helpers.test.ts`, `PriorPrsAccordion/PriorPrsAccordion.test.tsx`, `client/src/lib/hooks/query-keys.test.ts` | New / Changed | react-testing-library, typescript-expert |
| client | i18n | `client/messages/en/blast.json` | Changed | — |
| mcp | api | `mcp/src/api/client.ts` | Changed | typescript-expert, zod |
| mcp | tools / format | `mcp/src/tools/get-blast-radius.ts`, `mcp/src/format/blast.ts` (new) | Changed / New | typescript-expert, zod |
| mcp | errors / instructions | `mcp/src/errors.ts`, `mcp/src/instructions.ts` | Changed | typescript-expert |
| mcp | tests / docs | `mcp/test/tools/get-blast-radius.test.ts`, `mcp/test/format-blast.test.ts` (new), `mcp/test/{server,errors,api-client}.test.ts`, `mcp/test/helpers/fixtures.ts`, `mcp/README.md` | Changed / New | typescript-expert |

All `client/...` paths above are under `client/src/app/repos/[repoId]/pulls/[number]/_components/`.

### Constraints

- **C1** Dependencies point inward. `domain/` is pure TS with no Zod or I/O. Drizzle appears only in `infrastructure/`. Fastify and Zod only in `http/`. Concrete classes are built only in `blast/index.ts` and `container.ts`. Services take a narrow deps object, never the `Container`. — source: onion-architecture SKILL.md
- **C2** The blast module never imports the `repo-intel` folder, nor does any other module. It reaches the facade through `index.ts` lambdas into structurally typed domain ports (`IndexReader`). — source: onion-architecture, server/CLAUDE.md Conventions
- **C3** A route does parse → `getContext` → one use-case call → presenter. Not-found is `PullNotFound` (DomainError), mapped by `DOMAIN_STATUS`. No hand-made 404s. No new error codes without a `DOMAIN_STATUS` entry. — source: onion-architecture references/fastify.md; server/INSIGHTS 2026-11-26 (API contract from the repo)
- **C4** Contracts are edited in `server/src/vendor/shared` first and copied byte-identically to the client (`cp -R ../server/src/vendor/shared/. src/vendor/shared/`). `scripts/check-contracts.sh` must pass. A change there also triggers the mcp suite. — source: root CLAUDE.md, client/CLAUDE.md Gotchas, mcp/CLAUDE.md Gotchas
- **C5** Client imports from `@devdigest/shared` are `import type` only. Reason codes needed at runtime are mirrored locally in `constants.ts`. — source: client/INSIGHTS 2026-11-20 (runtime import 500s the dev build)
- **C6** No hard-coded UI text. Every string goes in `client/messages/en/blast.json`. Shared vendor primitives receive already-translated strings. — source: client/CLAUDE.md, client/INSIGHTS 2026-11-20 (i18n in shared components)
- **C7** Data only through `lib/hooks/blast.ts`, using `queryOptions` factories (keys `["pr-blast", prId]` and `["pr-history", prId]`). Not re-exported from `lib/hooks/index.ts` (no new `export *`). Query data is never copied into `useState`. — source: frontend-ui-architecture SKILL.md, `lib/hooks/index.ts` header
- **C8** Branching rules (card state, link building, graph layout, notes segments, reason fallback) live in `helpers.ts` with tests. Components only render. No component is defined inside another component's body. `"use client"` only on `.tsx` files with hooks or events and on the hooks file. — source: frontend-ui-architecture
- **C9** Colours come only from existing CSS variables (`--accent`, `--accent-text`, `--accent-bg`, `--warn`, `--warn-bg`, `--bg-surface`, `--bg-elevated`, `--bg-hover`, `--border`, `--border-strong`, `--text-*`). Primitives from `@devdigest/ui` (`SectionLabel`, `Badge`, `MonoLink`, `Button`, `Skeleton`, `Avatar`, `Icon`). No `vendor/ui` edits, no new UI library. `--sugg` equals `--accent`, so it is not used as a distinct colour. — source: client/CLAUDE.md, vendor/ui/README.md, client/INSIGHTS 2026-11-30 (token values)
- **C10** When one side of a border differs (open tree row, timeline), write longhand border properties. — source: client/INSIGHTS 2026-11-20 (React style shorthands)
- **C11** Every new reason code needs both a `KNOWN_REASONS` entry and an i18n key, with an explicit fallback. — source: client/INSIGHTS 2026-11-28
- **C12** The blast module makes no LLM call and has no git or clone access. It calls `getBlastRadius` at most once per request, only behind the index gate. — source: task P2; server/src/modules/repo-intel/README.md ("on a review it is only read")
- **C13** Limits come only from `repo-intel/constants.ts` (`MAX_CALLERS_PER_SYMBOL`) and travel through the facade and the response. History caps are named constants in `blast/domain/history.ts`. — source: task P2
- **C14** MCP: compact one-line JSON results. Errors are plain text `"<what>. Next: <step>."`. No `outputSchema`. No `console.log`. The tool description is one sentence ≤200 chars and param descriptions ≤60 chars. `INSTRUCTIONS` stays ≤7 lines and ≤750 chars (asserted in `test/server.test.ts`). PR-derived text appears only as JSON string values. — source: mcp/CLAUDE.md Conventions / Gotchas / Do not touch
- **C15** MCP: contracts come through the `@devdigest/shared` alias and are never copied. No `zod/*` path mapping. SDK v1. — source: mcp/CLAUDE.md, mcp/INSIGHTS 2026-11-30 (TS2589), root INSIGHTS 2026-11-30 (SDK v1)
- **C16** The Octokit adapter is the only place that imports octokit. GitHub GraphQL paths go in as **variables**, never interpolated into the query. Aliases are generated from the index only. SDK errors become `ExternalServiceError`. — source: onion-architecture ("External SDKs"), server/INSIGHTS 2026-11-28 (untrusted PR text)
- **C17** Bodies of other PRs are untrusted. They are rendered as React text segments only (no `dangerouslySetInnerHTML`), and only the current repo is queried. — source: server/INSIGHTS 2026-11-28, mcp/CLAUDE.md Gotchas
- **C18** Tests are hermetic: fakes for ports, `MockGitHubClient`, and an injected `fetch` in mcp. The Octokit adapter test uses `vi.stubGlobal('fetch', …)`. DB tests use the `*.it.test.ts` suffix. — source: server/CLAUDE.md, server/INSIGHTS 2026-11-30 (Octokit without network), TESTING.md
- **C19** Run `npx eslint .` in every touched package. No stale `eslint-disable`. — source: root INSIGHTS 2026-11-24 (linting)
- **C20** Do not touch `platform/local-only.ts`, the 127.0.0.1 binding, helmet or rate-limit. Never run `docker compose down -v`. Never read `~/.devdigest/secrets.json`. — source: server/CLAUDE.md, root CLAUDE.md Do not touch
- **C21** The architecture test stays green with an empty baseline. Never regenerate the baseline to hide a violation. — source: onion-architecture Enforcement
- **C22** Package managers: server uses global `pnpm`, client uses `npx -y pnpm@10`, mcp uses `npm`. — source: root CLAUDE.md, client/INSIGHTS 2026-11-20 (pnpm)

## 8. Implementation plan

Each step compiles and is testable on its own. Order matters only where "depends on" says so. Phase 1 = S1–S8 (P1 + P2 + tree/graph/resync wishes). Phase 2 = S9–S11 (Prior PRs). It is separable, and merging after S8 is valid.

### S1. Contract `PrBlastRadius` — package: server (+ client vendor sync) · depends on: —
- **Files:** `server/src/vendor/shared/contracts/brief.ts` (changed), `client/src/vendor/shared/contracts/brief.ts` (changed, cp).
- **Change:** add `BlastDegradedReason`, `BlastStats`, `BlastFileFacts` and `PrBlastRadius` (§5) plus their `z.infer` types, right after `BlastRadius`. Leave the existing schemas unchanged. Check that `vendor/shared/index.ts` re-exports `brief.ts`. Then `cp -R server/src/vendor/shared/. client/src/vendor/shared/`.
- **Skills to apply:** zod, typescript-expert.
- **Rules that must hold:** C4, C15.
- **Tests:** none new (types only). Covered by S4 and S8.
- **Done when:** `scripts/check-contracts.sh` passes · `pnpm typecheck` (server) · `npx -y pnpm@10 typecheck` (client) · `npm run typecheck` (mcp).

### S2. Facade: per-symbol caller cap + exposed limit — package: server · depends on: —
- **Files:** `server/src/modules/repo-intel/blast.ts`, `server/src/modules/repo-intel/types.ts` (changed); `server/test/repo-intel-blast-cap.test.ts` (new).
- **Change:** in `types.ts`, add `maxCallersPerSymbol?: number` to `BlastResult`. In `tryPersistentBlast`, replace `callers.slice(0, MAX_CALLERS_PER_SYMBOL)` with a per-`viaSymbol` cap: after sorting by rank, count per `viaSymbol` and keep the first `MAX_CALLERS_PER_SYMBOL` of each. Set `maxCallersPerSymbol: MAX_CALLERS_PER_SYMBOL` on every return (persistent, empty, ripgrep). Before editing, grep `server/src` for `getBlastRadius(` consumers and note any in the commit.
- **Skills to apply:** onion-architecture, typescript-expert.
- **Rules that must hold:** C13, C21.
- **Tests:** a fake `repository` (`tryGetIndexState` → full; `getSymbolRows`; `getResolvedCallers` returning 25 rows for symbol A and 3 for B; `getFileFacts`) → A has 20 callers, B has 3, they are ordered by rank, and `maxCallersPerSymbol === 20`.
- **Done when:** `pnpm exec vitest run test/repo-intel-blast-cap.test.ts` passes · `pnpm typecheck`.

### S3. Blast domain + application — package: server · depends on: S2
- **Files:** `server/src/modules/blast/domain/types.ts`, `domain/policies.ts`, `domain/ports.ts`, `domain/errors.ts`, `application/blast.service.ts` (new); `server/test/blast-policies.test.ts`, `server/test/blast-service.test.ts` (new).
- **Change:**
  - `types.ts`: plain types structurally compatible with the facade:
    - `IndexSnapshot { status: 'full'|'partial'|'degraded'|'failed'; lastIndexedSha: string; degradedReason?: BlastDegradedReasonCode }`
    - `RawBlast { changedSymbols; callers {file,symbol,viaSymbol,line,rank}[]; impactedEndpoints; factsByFile?; degraded?; reason?; maxCallersPerSymbol? }`
    - `PullRef { id; repoId; number; headSha; owner; name }`, `ChangedFile { path; additions; deletions }`
    - `BlastView` (domain result: camelCase groups, stats, degraded, reason, indexedSha, maxCallersPerSymbol, factsByFile, summary).
  - `ports.ts`:
    - `BlastRepository { findPull(workspaceId, prId): Promise<PullRef|undefined>; changedFiles(prId): Promise<ChangedFile[]> }`
    - `IndexReader { state(repoId): Promise<IndexSnapshot>; blast(repoId, files): Promise<RawBlast> }`
  - `errors.ts`: re-export `PullNotFound` from `_shared`.
  - `policies.ts`:
    - `gateFor(state, enabled): { call: boolean; reason: Reason | null }` (§3)
    - `isTestPath(path): boolean` and `groupDownstream(raw): DownstreamGroup[]` (§3 grouping, test-file filter first, declaring-file exclusion, dedup, sorting, per-symbol cap from `raw.maxCallersPerSymbol` as a second guard)
    - `statsOf(changedSymbols, groups)`, `summarize(stats, degraded)`, `degradedOf(gateReason, raw)`.
  - `blast.service.ts`: `class BlastService { constructor(deps: { repo: BlastRepository; index: IndexReader; enabled: boolean; log(line: BlastReadLog): void; now?(): Date }); forPull(workspaceId, prId): Promise<BlastView> }` (§4.1 flow; one `log` per call).
- **Skills to apply:** onion-architecture (references/layers.md), typescript-expert.
- **Rules that must hold:** C1, C2, C12, C13.
- **Tests:**
  - policies: the flat → grouped mapping on a 2-symbol fixture (mirrors prototype BLAST); a caller in the declaring file is dropped; callers in `server/test/x.test.ts`, `test/y.ts`, `a/b.it.test.ts`, `c/Run.test.tsx` are dropped and their `factsByFile` endpoints/crons do not appear, while `src/testing/z.ts` and `src/latest.ts` are kept; a duplicate file+line is deduped; groups and callers follow rank order; endpoints and crons are attributed only from that group's caller files; a symbol without callers is absent from groups; the `gateFor` table for every status/flag; stats and summary strings, including the `(index partial)` suffix.
  - service (fakes): unknown PR → `PullNotFound`; flag off → `index.blast` not called and reason `flag_off`; status `failed` → not called; `partial` → called once and reason `index_partial`; `full` → called once and `degraded: false`; empty files → not called; the log line has `source: 'index'` or `'skipped'`; the deps type has no llm/git member.
- **Done when:** `pnpm exec vitest run test/blast-policies.test.ts test/blast-service.test.ts` passes · `pnpm typecheck` · `pnpm exec vitest run test/architecture.test.ts`.

### S4. Blast infrastructure + HTTP + wiring — package: server · depends on: S1, S3
- **Files:** `server/src/modules/blast/infrastructure/blast.repository.ts`, `http/routes.ts`, `http/schemas.ts`, `http/presenter.ts`, `index.ts` (new); `server/src/modules/index.ts` (changed); `server/test/blast.it.test.ts` (new); `server/README.md`, `server/src/modules/repo-intel/README.md` (changed).
- **Change:**
  - `DrizzleBlastRepository implements BlastRepository`: `findPull` joins `pullRequests` and `repos` with a workspace filter (like `DrizzleIntentRepository.findPull`, plus `repoId`). `changedFiles` selects path, additions and deletions from `prFiles`, ordered by path.
  - `schemas.ts`: `IdParams` (from `_shared/schemas`) and `BlastResponse = PrBlastRadius`.
  - `presenter.ts`: `presentBlast(prId, view): PrBlastRadius` (snake_case; callers `{name: symbol, file, line}`).
  - `routes.ts`: `GET /pulls/:id/blast` with `response: { 200: BlastResponse }`.
  - `index.ts`:
    - `index: { state: (id) => c.repoIntel.getIndexState(id), blast: (id, f) => c.repoIntel.getBlastRadius(id, f) }`
    - `enabled: c.config.repoIntelEnabled` (add a getter in `container.ts` only if `config` is not readable)
    - `log: (line) => app.log.info({ blastRead: line }, 'blast radius read from repo-intel index')`
  - Register `blast` in `modules/index.ts`.
  - Docs: add a `blast` node `/pulls/:id/blast` under "Repo intelligence" in the server README API map mermaid, with a one-line note ("Blast radius: read from the repo-intel index, no model call"). Add "Blast Radius (`modules/blast`) consumes `getBlastRadius`" to the repo-intel README.
- **Skills to apply:** onion-architecture (references/fastify.md, references/drizzle.md), fastify-best-practices, drizzle-orm-patterns, zod, typescript-expert.
- **Rules that must hold:** C1, C3, C4, C12, C18, C20, C21.
- **Tests:** `blast.it.test.ts` (real Postgres; `ContainerOverrides.repoIntel` = a fake returning state `full` and a fixed `RawBlast`):
  - seeded PR → 200, the body passes `PrBlastRadius.parse`, and the groups and stats match;
  - random uuid → 404 `pull_not_found`;
  - fake state `degraded` → `degraded: true`, the reason is set and the fake's `getBlastRadius` call count is 0.
- **Done when:** `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run blast.it.test` (or without the env vars under Docker Desktop) · `npx eslint .` · the architecture test is green.

### S5. Client data hook — package: client · depends on: S1
- **Files:** `client/src/lib/hooks/blast.ts` (new); `client/src/lib/hooks/query-keys.test.ts` (changed).
- **Change:** `"use client"`. `blastQueries = { forPull: (prId) => queryOptions({ queryKey: ["pr-blast", prId] as const, queryFn: () => api.get<PrBlastRadius>(`/pulls/${prId}/blast`) }) }`. `usePrBlast(prId: string | null)` with `enabled: !!prId` and `staleTime: 60_000`. Types are `import type` from `@devdigest/shared`. Not added to `lib/hooks/index.ts`.
- **Skills to apply:** frontend-ui-architecture (references/data-and-logic.md), react-best-practices, typescript-expert, react-testing-library (test).
- **Rules that must hold:** C5, C7.
- **Tests:** the key shape `["pr-blast", id]` in `query-keys.test.ts`.
- **Done when:** `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 vitest run src/lib/hooks/query-keys.test.ts`.

### S6. BlastRadiusCard — states, stats, tree, degraded badge + resync, i18n — package: client · depends on: S5
- **Files:** under `client/src/app/repos/[repoId]/pulls/[number]/_components/`:
  - `BlastRadiusCard/{BlastRadiusCard.tsx, index.ts, helpers.ts, helpers.test.ts, constants.ts, styles.ts, BlastRadiusCard.test.tsx, hooks/useBlastResync.ts}` (new)
  - `BlastRadiusCard/_components/{BlastStats, ViewToggle, BlastTree, DegradedNotice}/{<Name>.tsx, index.ts, styles.ts}` (new)
  - `OverviewTab/OverviewTab.tsx`, `PrDetailView/PrDetailView.tsx` (changed)
  - `client/messages/en/blast.json` (changed).
- **Change:**
  - `helpers.ts`:
    - `cardState(query, data) → { state: 'loading'|'error'|'unavailable'|'noSymbols'|'noDownstream'|'data' }` (§4.3)
    - `callerHref(repoFullName, data.indexed_sha, headSha, caller) → string | null` (via `githubBlobUrl`; null without a repo name)
    - `symbolLabel(name, kind)`, `reasonKey(reason)` (fallback `no_data`), `isCapped(group, max)`, `resyncSettled(before, now)`.
  - `constants.ts`: `KNOWN_REASONS`, `RESYNC_POLL_TIMEOUT_MS = 120_000`.
  - `BlastRadiusCard`: `<section data-testid="blast-radius-card">` with `SectionLabel icon="Workflow"`. The toggle owns `view` state (`'tree' | 'graph'`; graph content arrives in S7, until then the Graph button is hidden).
  - `BlastStats`: 4 items (`Code`, `CornerDownRight`, `Globe`, `Clock`; numbers bold `tnum`; gap 16; font 12.5).
  - `ViewToggle`: a segmented control; buttons with `aria-pressed`; styles from the prototype numbers.
  - `BlastTree`: `openSymbols` local state, initialised with the first group; header `<button aria-expanded>`; caller rows with `MonoLink href`; the cap line; endpoint chips (`Badge mono icon="Globe" color="var(--accent-text)" bg="var(--accent-bg)"`); cron chips (`Badge mono icon="Clock" color="var(--warn)" bg="var(--warn-bg)"`).
  - `DegradedNotice`: the badge plus Resync (`Button kind="ghost" size="sm" icon="RefreshCw"`).
  - `useBlastResync(repoId, prId)`: wraps `useResyncRepoIntel` and `useRepoIntelStatus(repoId, polling)`. It captures `updatedAt` and `lastIndexedSha` at click time; when they change it calls `invalidateQueries(blastQueries.forPull(prId).queryKey)` and stops; it times out after `RESYNC_POLL_TIMEOUT_MS`.
  - `OverviewTab`: new props `repoId`, `repoFullName`, `headSha`. Layout: a two-column grid row (IntentCard | BlastRadiusCard, `1fr 1fr`, gap 16, styles in `OverviewTab/styles.ts`), then the description at full width; one column below the narrow breakpoint (§3 Placement).
  - `PrDetailView`: pass `repoId`, `repoFullName` and `pr.head_sha`.
  - `blast.json` adds:
    - `title`, `loadError`, `retry`, `noSymbols`, `unavailable`, `callersCapped` ("Showing top {count} callers by rank"), `viewAria`
    - `degraded.badge` ("Index incomplete · {reason}"), `degraded.reason.{flag_off,index_failed,index_partial,repo_too_large,no_data}`, `degraded.flagOffHint`
    - `resync`, `resyncing`
    - `legend.{changed,callers,endpoints}`, `graph.more` ("+{count} more")
    - change `callerCount` to ICU plural `"{count, plural, one {# caller} other {# callers}}"` and `stat.crons` to `"crons"` (the stats row reads "1 cron(s)"; the plural forms `stat.*` become ICU plurals: `"{count, plural, one {symbol} other {symbols}}"` etc.).
  - No i18n wiring needed: `client/src/i18n/request.ts` loads every `messages/en/*.json` file as a namespace (verified 2026-12-01).
- **Skills to apply:** frontend-ui-architecture (references/components.md), react-best-practices, next-best-practices, typescript-expert, react-testing-library.
- **Rules that must hold:** C5–C11, C22.
- **Tests:**
  - `helpers.test.ts`: every `cardState` branch; `callerHref` prefers `indexed_sha`, falls back to `headSha`, returns null without a repo name; the `reasonKey` fallback; `resyncSettled`.
  - `BlastRadiusCard.test.tsx` (mock `fetch` / hooks, `NextIntlClientProvider` with `blast`):
    - stats numbers render;
    - the first symbol is expanded and the second is collapsed; a click toggles it;
    - the caller link `href` equals the exact blob URL with `#L<line>` and `target="_blank"`;
    - endpoint chips and cron chips render in separate rows;
    - `noDownstream` text appears for empty groups;
    - the degraded `index_partial` badge text and a Resync click → `POST /repos/<repoId>/resync`;
    - for `flag_off` there is no Resync button.
- **Done when:** `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .`.

### S7. Graph view + Tree/Graph toggle — package: client · depends on: S6
- **Files:** `BlastRadiusCard/_components/BlastGraph/{BlastGraph.tsx, index.ts, helpers.ts, helpers.test.ts, constants.ts, styles.ts}` (new); `BlastRadiusCard/BlastRadiusCard.tsx`, `BlastRadiusCard.test.tsx` (changed).
- **Change:**
  - `helpers.ts`:
    - `layoutGraph(downstream, factsByFile, opts) → { width, height, nodes: { id, kind: 'symbol'|'caller'|'endpoint'|'more', x, y, w, label }[], edges: { from, to, weak: boolean }[] }`. Columns at x 70 / 290 / 500 (node widths 100 / 130 / 150), row pitch 40, `MAX_GRAPH_NODES_PER_COLUMN = 12` plus a "more" node. Callers are deduped by name+file; endpoints are deduped.
    - `truncateLabel(s, 16)`.
  - `BlastGraph`: an `<svg role="img" aria-label>` inside an `overflow-x: auto` wrapper. Bezier paths `M x1,y C mid,y1 mid,y2 x2,y2`. Rects with `rx=6`, `fill var(--bg-elevated)` and strokes accent / border-strong / accent. Mono text at 11px. A legend row below. The empty state uses `graph.empty`.
  - Show the Graph button in the toggle.
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert, react-testing-library.
- **Rules that must hold:** C6, C8, C9.
- **Tests:**
  - helpers: column assignment; caller→endpoint edges come only from `facts_by_file` of that caller file; the cap creates a "more" node with the right count; truncation.
  - card test: clicking Graph shows the svg with its aria-label and `aria-pressed` flips.
- **Done when:** `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .`.

### S8. MCP `get_blast_radius` — package: mcp · depends on: S1, S4
- **Files:** `mcp/src/api/client.ts`, `mcp/src/tools/get-blast-radius.ts`, `mcp/src/errors.ts`, `mcp/src/instructions.ts` (changed); `mcp/src/format/blast.ts` (new); `mcp/test/tools/get-blast-radius.test.ts`, `mcp/test/server.test.ts`, `mcp/test/errors.test.ts`, `mcp/test/api-client.test.ts`, `mcp/test/helpers/fixtures.ts` (changed); `mcp/test/format-blast.test.ts` (new); `mcp/README.md` (changed).
- **Change:**
  - `ApiClient.getBlast(prId): Promise<PrBlastRadius>` → `request('GET', `/pulls/${seg(prId)}/blast`, PrBlastRadius)`.
  - `format/blast.ts`: `toBlastResult(repo, prNumber, data)` (§4.8; `MAX_CHANGED_SYMBOLS = 50`; hints) and `fitBlastToBudget(out, maxChars = MAX_RESPONSE_CHARS)` (pops trailing `downstream`; sets `truncated` and `downstream_total`).
  - Tool:
    - `inputSchema = { repo: repoField, pr_number: prNumberField }`
    - description: "Get a PR's blast radius from DevDigest's prebuilt index: changed symbols, their callers (file:line), and affected endpoints and crons." (one sentence, ≤200 chars)
    - `annotations: READ_ONLY`
    - handler: `guarded` → `resolveRepo` → `withPull(repo, n, (prId) => api.getBlast(prId))` → `ok(fitBlastToBudget(toBlastResult(...)))`.
  - `errors.ts`: remove the `blast_radius` condition and its message.
  - `instructions.ts` line 5 → "get_conventions lists a repo's accepted coding conventions; get_blast_radius(repo, pr_number) maps what a PR can affect (callers, endpoints, crons)." Keep ≤7 lines and ≤750 chars.
  - README: update the tool table row.
- **Skills to apply:** typescript-expert, zod.
- **Rules that must hold:** C14, C15, C18, C22.
- **Tests:**
  - tool: happy path (fake routes `GET /repos`, `GET /repos/:id/pulls`, `GET /pulls/:id/blast`) → `isError` false and `downstream` deep-equals the fake API body's `downstream` (**the same map**); unknown PR → `pr_not_found` text with the known numbers; a degraded body → `hint` contains "resync"; a malformed body → contract-mismatch text.
  - `format-blast`: the changed-symbols cap and `_total`; budget trimming sets `truncated` and `downstream_total`; `facts_by_file` is omitted.
  - `server.test.ts`: replace the stub case with a happy-path call; the description limits still pass.
  - `errors.test.ts`: drop the blast rows.
  - `api-client.test.ts`: `getBlast` parses and rejects a mismatch.
- **Done when:** `npm run typecheck` · `npm test` · `npx eslint .` (in `mcp/`) · a manual live check per mcp/INSIGHTS 2026-12-01 (fresh stdio server from the current sources) returns the same groups as `curl 127.0.0.1:3001/pulls/<uuid>/blast`.

### S9. GitHub port + adapter: merged PRs per path (phase 2) — package: server (+ client vendor sync) · depends on: —
- **Files:** `server/src/vendor/shared/adapters.ts` (changed) + `client/src/vendor/shared/adapters.ts` (cp); `server/src/adapters/github/octokit.ts`, `server/src/adapters/mocks.ts` (changed); `server/test/github-octokit-history.test.ts` (new).
- **Change:**
  - Add `MergedPullRef`, `PathPullHistory` and `GitHubClient.listMergedPullsForPaths(repo, paths, perPath)` (§5).
  - Octokit: one `this.octokit.graphql` call. Query variables `$owner, $name, $n, $p0…$p{k}`. Aliases `p{i}: history(path: $p{i}, first: $n) { nodes { associatedPullRequests(first: 3) { nodes { number title mergedAt body author { login } } } } }` under `repository { defaultBranchRef { target { ... on Commit { … } } } }`. Wrapped in `withRetry` / `withTimeout`. Map to `PathPullHistory[]`. Empty `paths` → `[]` with no call.
  - `MockGitHubClient`: returns a deterministic fixture (2 paths, 3 PRs, one unmerged).
  - Sync the client copy and run `scripts/check-contracts.sh`.
- **Skills to apply:** onion-architecture ("External SDKs"), typescript-expert, zod (vendor path).
- **Rules that must hold:** C4, C16, C18, C21.
- **Tests:** `vi.stubGlobal('fetch')` serves `/graphql`: assert the request body carries the paths in `variables`, not in the query text; the mapping (author login, mergedAt null kept); empty paths → no fetch.
- **Done when:** `pnpm typecheck` · `pnpm exec vitest run test/github-octokit-history.test.ts` · `scripts/check-contracts.sh` · `npx -y pnpm@10 typecheck` (client) · `npm run typecheck` (mcp).

### S10. Prior-PRs use case + route (phase 2) — package: server · depends on: S4, S9
- **Files:** `server/src/modules/blast/domain/history.ts`, `server/src/modules/blast/application/prior-prs.service.ts` (new); `blast/domain/ports.ts`, `blast/http/{routes,schemas,presenter}.ts`, `blast/index.ts` (changed); `server/test/blast-history.test.ts` (new); `server/test/blast.it.test.ts`, `server/README.md` (changed).
- **Change:**
  - `history.ts`: `MAX_HISTORY_PATHS = 10`, `HISTORY_COMMITS_PER_PATH = 10`, `MAX_PRIOR_PRS = 5`, `NOTES_MAX_CHARS = 240`, plus:
    - `pickHistoryPaths(files)` (churn desc, then path)
    - `buildHistory(perPath, currentNumber)` (merge by number, merged only, exclude current, union and sort `filesOverlap`, sort `mergedAt` desc then number desc, cap)
    - `noteExcerpt(body)` (§3).
  - Port: `PullHistorySource { mergedPullsForPaths(repo: {owner, name}, paths, perPath): Promise<PathPullHistory-like[]> }`, with domain-local structural types.
  - `PriorPrsService.forPull(workspaceId, prId): Promise<PriorPr[]>` (`PullNotFound`; errors from the source propagate).
  - `index.ts`: `source: { mergedPullsForPaths: async (r, p, n) => (await c.github()).listMergedPullsForPaths(r, p, n) }`.
  - Route `GET /pulls/:id/history` → `PrHistory` (presenter maps to `pr_number`, `title`, `merged_at`, `author`, `files_overlap`, `notes`).
  - API map: add `/pulls/:id/history`.
- **Skills to apply:** onion-architecture, fastify-best-practices, zod, typescript-expert.
- **Rules that must hold:** C1–C3, C16–C18, C21.
- **Tests:**
  - `blast-history.test.ts` (pure + service with a fake source): merge across paths unions `files_overlap`; the current PR and unmerged PRs are excluded; ordering and cap; `noteExcerpt` strips comments, images and tags, keeps the first paragraph, truncates with "…" and returns "" for a null body; `pickHistoryPaths` takes the top 10 by churn; unknown PR → `PullNotFound`.
  - `blast.it.test.ts`: with the `github` override = `MockGitHubClient` → 200 parsed by `PrHistory`.
- **Done when:** `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · integration `blast.it.test` · `npx eslint .` · the architecture test is green.

### S11. Prior-PRs accordion (phase 2) — package: client · depends on: S6, S10
- **Files:** `client/src/lib/hooks/blast.ts` (changed); `BlastRadiusCard/_components/PriorPrsAccordion/{PriorPrsAccordion.tsx, index.ts, helpers.ts, helpers.test.ts, styles.ts, PriorPrsAccordion.test.tsx}` (new); `BlastRadiusCard/BlastRadiusCard.tsx` (changed); `client/messages/en/blast.json` (changed); `client/src/lib/hooks/query-keys.test.ts` (changed).
- **Change:**
  - Add `blastQueries.history(prId)` (key `["pr-history", prId]`, `staleTime: 600_000`) and `usePrHistory(prId)`.
  - `helpers.ts`: `noteSegments(text): { kind: 'text'|'code'|'bold'; text: string }[]` and `historyState(query)`.
  - Accordion per §4.7 (header `<button aria-expanded>`, border radius 7, row padding 10px 14px, `#N` as `MonoLink href={githubPrUrl(repoFullName, n)}`, `Avatar size={15}`, date via next-intl `useFormatter().dateTime`). It renders under a 1px divider in every card state except loading and error.
  - i18n keys: `history.title` ("Prior PRs touching these files"), `history.empty`, `history.error`, `history.loading`, `history.merged` ("{author} · merged {date}").
- **Skills to apply:** frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert, react-testing-library.
- **Rules that must hold:** C5–C10, C17.
- **Tests:**
  - `noteSegments` for inline code, bold, unclosed markers (left as text) and plain text;
  - the accordion is closed by default with the count badge; opening shows the rows, the `#N` link `href` and notes segments without HTML injection (a `<script>` string renders as text);
  - the error state shows `history.error`.
- **Done when:** `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .`.

### Contracts & migrations
- `contracts/brief.ts` (S1) and `adapters.ts` (S9) → both vendor/shared copies, then `scripts/check-contracts.sh`. The mcp suite re-runs because `server/src/vendor/shared/**` changed.
- No DB migration: the feature only reads `pull_requests`, `pr_files`, `repos` and the repo-intel tables through the facade.

### Verification

| Package | Commands (in this order) |
|---------|--------------------------|
| repo root | `scripts/check-contracts.sh` |
| server | `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `pnpm exec vitest run test/architecture.test.ts` · `npx eslint .` · integration: `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true pnpm exec vitest run .it.test` |
| client | `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .` |
| mcp | `npm run typecheck` · `npm test` · `npx eslint .` |
| reviewer-core | untouched — no run needed |

Live check and demo scenario (1–3 min video via the demo-video skill; AC4, AC5, AC7, AC8):
1. Prepare a test PR on the user's fork that changes a shared server helper used by ≥2 route files (for example a function in `server/src/modules/reviews/…/helpers.ts`; confirm callers with `git grep` first). Before recording, run `POST /repos/<repoId>/resync` for the fork: the local `fojor/dev-digest` index is stale (2026-11-20, `92268dc`, no conventions/intent/skills/mcp modules). Wait for `GET /repos/<repoId>/index-state` → `status: full`, then dry-run the route and confirm ≥2 non-test callers and ≥1 endpoint before opening the PR page.
2. Open the PR → Overview → the Blast radius card. Show the stats row.
3. Expand the symbol and show the callers as `file:line` and the endpoint chips (and cron chips if any).
4. Open one caller file at that line to show it really calls the changed function. Click `file:line` and show that GitHub opens that exact line (read the href and `open` it in the same tab; root INSIGHTS 2026-11-27).
5. Toggle to Graph and back.
6. Show the no-callers state on a docs-only or new-symbol PR, and the incomplete-index state. For example, use a repo whose index is `partial` or not built, or temporarily start the server with `REPO_INTEL_ENABLED=false` for the `flag_off` text. Click Resync.
7. In Claude Code ask "what can PR #N in owner/name affect?". `get_blast_radius` returns the same groups as the UI.
8. Closing sentence: "No model and no re-parse: repo-intel indexed the repo at clone time, and Blast Radius only reads that index — one indexed query per PR, deterministic and free."

Scroll the PR page with `scrollTo` testid `blast-radius-card` (root INSIGHTS 2026-11-30).

PR: commit everything first. Ask the user to run `/pr-self-review` on the clean tree, then `gh pr create` (root INSIGHTS 2026-11-25, 2026-11-27). The PR description lists which subagent did what (planner: this spec; implementer: S1–S11; plan-verifier / architecture-reviewer: reviews; test-writer if used) and links the demo video.

## 9. Risks & open points
- **R1** (resolved 2026-12-01) The facade cap change (S2) could affect other consumers of `getBlastRadius`. A grep shows none besides the facade itself (`repo-intel/service.ts`, `types.ts`), so the per-symbol cap is safe.
- **R2** Response size grows with per-symbol caps (symbols × 20 callers). Mitigation: the UI collapses groups, the graph caps each column at 12, and MCP trims to a 30k budget with `truncated`.
- **R3** Persistent callers count only references whose `decl_file` resolved (precision over recall), so a real caller may be missing. Mitigation: the UI says "callers found in the index" and does not claim completeness. Out of scope to change.
- **R4** `index_partial` keeps the badge until a full index lands. A resync may not reach `full` on huge repos (soft budget). Mitigation: the badge text names the reason. The Resync button times out and comes back after 120 s.
- **R5** `indexed_sha` links point to the default-branch commit the index saw. If that commit was never pushed (local-only clone state), GitHub 404s. Mitigation: fall back to `head_sha` when `indexed_sha` is empty. Rare, because clones come from origin.
- **R6** GraphQL history with 10 aliases × 10 commits × 3 associated PRs can be slow on big repos. Mitigation: a separate lazy query with a 10-minute staleTime; the map never waits for it.
- **R7** AC4 depends on a real test PR and on endpoints being extracted into `file_facts` for the caller files. Mitigation: step 1 of the demo picks a helper whose callers are Fastify route files. If `file_facts.endpoints` is empty for them, record it in §9 of the implementation record instead of faking data.
- **R8** The devdigest-mcp spec (`docs/features/devdigest-mcp/spec.md` AC10 and its §4 rows) describes the stub. doc-writer should add a superseded note pointing here. This spec does not edit that file.
- **R9** (resolved 2026-12-01) `container.config` is a public `readonly config: AppConfig` (`platform/container.ts:95`), and `client/src/i18n/request.ts` loads all namespaces from `messages/en/`. Octokit 4 (already a dependency) provides `graphql` for S9.
- **R10** Index noise beyond tests: client fetch hooks (`client/src/lib/hooks/*.ts`) are indexed as endpoint sources with template paths like `GET /agents/${id}`. They stay visible (only tests are filtered, by decision). Pick the demo helper so that its callers are server `routes.ts` files.
- Not in this spec: architecture and security review (separate agents) · e2e flow for the card · Risks / Review-focus blocks of the prototype · prior-PR history in MCP · transitive BFS callers.
- The prototype (course design artifact) was used only for visual numbers and mock shapes. Everything the implementer needs from it is in §7 "Design reference"; there is no dependency on the temporary decoded files.

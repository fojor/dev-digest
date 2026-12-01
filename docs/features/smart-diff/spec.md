# Smart Diff (M3 / L03) — spec & implementation plan

Status: in progress (implementation in the working tree, not yet verified) · Size: L (one new model-free route, a contract enum change in both vendor copies, 3 client surfaces, no migration) · Packages: server, client (reviewer-core untouched) · Branch: lab-03 · Base commit: 3f9e360 · Date: 2026-11-29

## 1. Problem

The PR detail "Files changed" tab (DiffTab → DiffViewer) shows files in GitHub order, and agent findings only show up on the Agent runs tab. A reviewer reading the diff has no hint which files carry the real change (core) and which are noise (lock files, snapshots, docs), and cannot see what the review found on a line while reading that line.

## 2. Goal

Smart Diff changes two things.

| # | Surface | What changes |
|---|---------|--------------|
| S-A | Files changed tab, order | A new model-free endpoint `GET /pulls/:id/smart-diff` classifies each file as core / tests / wiring / docs / boilerplate. The tab shows the files in groups in that fixed order. A toggle switches back to the original GitHub order. |
| S-B | Files changed tab, findings | Review findings appear inside the diff in three places: a group-header counter of files with findings, a dot on the file card, and a finding comment under the anchored line with a severity bar and label, plus Accept/Dismiss. |

The classifier is a pure domain function, so L08 can reuse it as a prompt pre-filter.

Out of scope: see §9 ("Out of scope").

## 3. Decisions (agreed)

The former plan's Assumptions (A1–A10) and Open questions (Q1, Q2) are folded in here with their IDs. Q1 and Q2 were resolved with the user on 2026-11-29; there are no open questions.

| Topic | Decision |
|-------|----------|
| A1. One owner per fact (the "two sources of truth" decision) | **Role/grouping:** the server is the only source (`GET /pulls/:id/smart-diff`); the client never re-implements the classifier. **Everything about findings** (group counters, file dots, line bars, comment cards, empty state): the client takes these only from `usePrReviews(prId)` through one pure helper, `selectDiffFindings`. The client ignores `finding_lines` from the route; that field is filled for API consumers (L08 pre-filter, a future MCP). **Why:** the card body needs id, title, rationale and accept/dismiss state, which only the reviews query has. Invalidation already covers that query (run done, accept/dismiss), so the smart-diff query never has to be refreshed for findings. **The one duplicated rule** — "latest review per agent, dismissed excluded from counts" — is written once per package, documented in both places and pinned by tests on both sides (see R1). |
| A2. "Latest review" | The newest review per agent. Key: `agent_id ?? '∅'`, over reviews ordered newest-first, on both the server and the client. A "Run review (all)" writes one review per agent, so taking only the single newest row would drop the other agents' findings; taking every historical review would duplicate findings on re-runs. |
| A3. Empty groups | Not returned. The server returns only roles that have at least one file, in the fixed display order. AC1 ("five groups") is demonstrated with a PR or fixture that has files of all five roles. |
| A4. Dismissed findings | Stay visible but don't count. They still render (muted card with a "dismissed" tag, so the state change shows). They are excluded from `finding_lines`, group counters, file dots and line bars. Accepted findings count. |
| A5. Anchor = new side only | A finding anchors to the rendered line with `kind ∈ {add, ctx}` and `newNo === start_line` (key `RIGHT:${start_line}`). Anything else, including a file with `patch: null`, goes to the outside-the-diff block of that file card. Findings whose `file` is not among the PR files are not shown in the diff (still on Agent runs); the grounding gate normally prevents them. |
| A6. Glob semantics in the classifier | Patterns written with a leading `**/` match at any depth. Patterns without it (`dist/**`, `build/**`, `e2e/**`, `docs/**`, `.github/**`, `.claude/**`) match from the repo root only. Basename patterns (`*.lock`, `index.ts`, `*.config.*`, `README*`, …) match the last segment at any depth. `README*`, `CHANGELOG*`, `LICENSE*` and `*.md` are case-insensitive; everything else is case-sensitive. Small extensions, stated and pinned in tests: `*.spec.tsx`, `docker-compose*.yaml`, `index.js`. Paths are GitHub posix paths; a leading `./` is stripped defensively. |
| A7. Comment toggle default | `showComments` starts `true` (shown): finding cards and GitHub comments render under their lines, and "Hide comments" collapses them. Dots, counters and line bars + labels are always visible. The cards under the lines follow the toggle (AC15). The toggle label counts GitHub comments + active findings. (Changed 2026-11-30 from hidden by default, see Q1.) |
| A8. Toggle resets collapse state | Switching the order toggle remounts the file lists, so each file's collapsed state resets to its default. Accepted. |
| A9. Fallback while grouping data is missing | While the smart-diff query loads or fails, the tab renders the original order (no skeleton flash) and the order toggle is hidden. A file present in `pr.files` but missing from the response (stale query after a sync) goes into the core bucket. |
| A10. `split_suggestion` is minimal | `{ too_big: false, total_lines: Σ(additions+deletions), proposed_splits: [] }`. `pseudocode_summary` is omitted (nullish). The existing `largeTitle` / `largeBody` i18n keys stay unused. |
| Q1. Default of comments/findings once a review exists | Decided 2026-11-29: A — keep hidden. **Revised 2026-11-30 by the user: shown by default (A7)**, so a reviewer sees the findings without an extra click. |
| Q2. Do root-anchored globs (`dist/**`, `docs/**`) also match nested package folders (`client/dist/…`)? | **Decided: A — root only (A6).** `**/build/` would misclassify source folders named `build`. Pinned in the classifier table with `client/dist/app.js` → core and `server/src/build/compile.ts` → core. Revisit in L08 (see R6). |
| Where the classifier lives | In the reviews module (`reviews/domain/smart-diff/`), which L08 (reviews prompt) can import. If another module ever needs it, move it to reviewer-core (cross-module pure logic belongs there; INSIGHTS server 2026-11-25). |

## 4. Behaviour

### 4.1 Role classification
- Five roles, in display order: `core`, `tests`, `wiring`, `docs`, `boilerplate` (`SmartDiffRole`).
- Precedence (first matching rule wins, `core` is the fallback) differs from display order: boilerplate → tests → wiring → docs → core. Both orders live only in `reviews/domain/smart-diff/constants.ts`.
- Rules (each regex carries a comment with the glob it encodes, see A6):
  - **boilerplate:** `*.lock`, `pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `^dist/`, `^build/`, `(^|/)__snapshots__/`, `\.snap$`, `\.generated\.`, `\.min\.js$`.
  - **tests:** `\.(test|spec)\.tsx?$` (covers `.it.test.ts`), `(^|/)(test|tests|__tests__)/`, `^e2e/`.
  - **wiring:** `(^|/)index\.[jt]s$`, `(^|/)[^/]+\.config\.[^/]+$`, `(^|/)tsconfig[^/]*\.json$`, `(^|/)\.eslintrc[^/]*$`, `(^|/)\.env[^/]*$`, `(^|/)docker-compose[^/]*\.ya?ml$`, `^\.github/`, `^\.claude/`.
  - **docs:** `\.md$` (case-insensitive), `^docs`, `(^|/)README[^/]*$`, `(^|/)CHANGELOG[^/]*$`, `(^|/)LICENSE[^/]*$` (case-insensitive).
- Lock files (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `*.lock`) land in boilerplate (AC2).
- Pinned precedence/edge cases: `__tests__/__snapshots__/x.snap` → boilerplate, `.claude/skills/security/SKILL.md` → wiring, `e2e/README.md` → tests, `__tests__/x.md` → tests (tests beats docs), `./src/a.ts` → core.

### 4.2 Grouping and order
- The tab shows role groups in the order core → tests → wiring → docs → boilerplate; each header shows the role label and "N files". Empty roles are left out (A3).
- Inside a group, the client orders files by `pr.files` (the server's in-group order is heap order, see R2).
- A segmented "Smart order | Original order" switch changes to GitHub order and back; findings keep working in both modes (AC7). The toggle is hidden while grouping data is missing (A9). Toggling resets each file's collapsed state (A8).
- Group headers are sticky, directly under the sticky PR header (z-index 4 below the PR header's 5; offset = measured PR header height).

### 4.3 Collapse
- On open, every file in the docs and boilerplate groups is collapsed. Other files follow `AUTO_EXPAND_MAX_LINES` (200). The rule is `open = !defaultCollapsed && lines <= AUTO_EXPAND_MAX_LINES`.
- A finding comment collapses to a one-line header and expands again (comes from the reused `FindingCard`).

### 4.4 Inline findings
- Source: the newest review per agent (A2); the client takes the data only from `usePrReviews` (A1).
- **Group header:** after a review has run, one count per severity of the active findings in the group, each a pill outlined and lettered in the severity colour (`SEV[sev].c`), strongest first, placed before "N files". The counters are filter buttons, like the severity counters of a review run: clicking one shows only the group's files with an active finding of that severity (the header then reads "M of N files"); clicking it again clears the filter. One level at a time, per group; a filter whose level has no active finding left (e.g. after Dismiss) drops by itself. The filter applies to Smart order only.
- **File card:** a dot without a number next to the path when the file has at least one active finding, coloured by the strongest active severity. It looks different from the GitHub comment counter (MessageSquare icon + number).
- **Line:** a finding anchors under the line whose new-side number equals `start_line` (A5). The line gets a coloured left bar (a separate absolutely-positioned element) and a right-hand label: CRITICAL → "blocker", WARNING → "warning", SUGGESTION → "suggestion" (INFO → "info", never sent by the server). Bars, labels, dots and counters are always visible.
- **Comment card:** with comments shown, the finding renders under the anchored line with severity, title and rationale and Accept/Dismiss.
- **Accept/Dismiss:** calls `POST /findings/:id/(accept|dismiss)`; the card shows the new state; counters, dots and bars drop dismissed findings (A4).

### 4.5 Outside-diff block
- A finding whose `start_line` is not a rendered new-side line of the patch appears in a separate block (title `smartDiff.findingsOutsideDiff`) at the end of that file card. It is never dropped; this also holds for a file with `patch: null` (no lines).

### 4.6 Comment toggle
- Finding comments (anchored and outside-the-diff) are hidden or shown by the same toggle that controls GitHub comments. The toggle is visible when GitHub comments or findings exist (`commentCount + activeFindings > 0`). Default shown (A7).

### 4.7 Empty state and refresh
- When the PR has no reviews, the tab shows a muted "Review not run yet" hint (`smartDiff.reviewNotRun`) and no zero counters or dots (AC19).
- Counters and indicators update after Run review and after Accept/Dismiss without a page reload, via query invalidation, including a run that finishes while the Files changed tab is open (AC20).

### 4.8 No model call
- Viewing Smart Diff makes no LLM call; grouping works for a PR with zero reviews (AC11).

## 5. API

### `GET /pulls/:id/smart-diff`
- Params: `IdParams` (`:id` is the PR uuid). No auth, no body. Default global rate limit (cheap read).
- Response `200`: `SmartDiffResponse` (= `SmartDiff` in `server/src/vendor/shared/contracts/review-api.ts` / `brief.ts`), declared as `schema.response[200]`. Fields used: `groups[].role`, `groups[].files[]` (`path`, `additions`, `deletions`, `finding_lines: number[]`), `split_suggestion` (`too_big`, `total_lines`, `proposed_splits`); `pseudocode_summary` is omitted.
  - Only non-empty roles are returned, in display order (A3). `finding_lines` = unique ascending `start_line` of non-dismissed findings of the latest review per agent whose `file` equals the path (A2, A4).
  - `split_suggestion` is minimal (A10).
- Errors: `{ error: { code, message, details } }`. A missing PR → `PullNotFound` → `pull_not_found` → 404 (already in `DOMAIN_STATUS`); validation → 422.
- No model, intent or git call (C5).

### Contract change
- `SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate'])` in both vendor copies (see §8 "Contracts & migrations").

### Client query
- `reviewQueries.smartDiff(prId)` → key `["smart-diff", prId]`, hook `usePrSmartDiff(prId)` in `client/src/lib/hooks/reviews.ts`.

## 6. Acceptance criteria

P1
- **AC1** Files changed shows the role groups in the order core → tests → wiring → docs → boilerplate. Each header shows the role label and "N files". Empty roles are left out (assumption A3).
- **AC2** Lock files (`pnpm-lock.yaml`, `package-lock.json`, `yarn.lock`, `*.lock`) land in boilerplate.
- **AC3** On open, every file in the docs and boilerplate groups is collapsed. Other files follow `AUTO_EXPAND_MAX_LINES`.
- **AC4** After a review has run, each group header shows the number of active findings in the group per severity (CRITICAL, WARNING, SUGGESTION, INFO — strongest first, zero counts omitted), each a pill outlined and lettered in that severity's colour, placed before "N files". (Changed 2026-11-30 from a single count of files with findings, which looked critical whatever the severity.)
- **AC5** A file card with at least one active finding shows a dot without a number next to the path. It looks different from the GitHub comment counter (MessageSquare icon + number).
- **AC6** With comments shown, the finding comment renders under the line whose new-side number equals `start_line`, with severity, title and rationale.
- **AC7** The "Original order" toggle switches to GitHub order and back. Findings keep working in both modes.
- **AC8** (manual) PR opened and demo video recorded: final manual steps, not part of this plan.

P2
- **AC9** The classification patterns, their precedence and the display order live in one `constants.ts`. A classifier unit-test table covers every role plus the 3 pinned cases: `__tests__/__snapshots__/x.snap` → boilerplate, `.claude/skills/security/SKILL.md` → wiring, `e2e/README.md` → tests.
- **AC10** The route response passes `SmartDiff` contract validation (Fastify response schema plus a unit test with `SmartDiff.parse`). `SmartDiffRole` has the 5 values in BOTH `brief.ts` copies, and `scripts/check-contracts.sh` passes.
- **AC11** Viewing Smart Diff makes no LLM call (a unit test asserts `llmFor` is never called). Grouping works for a PR with zero reviews.
- **AC12** A line with a finding gets a coloured left bar and a right-hand label: CRITICAL→"blocker", WARNING→"warning", SUGGESTION→"suggestion".
- **AC13** Accept/Dismiss on an in-diff finding calls `POST /findings/:id/(accept|dismiss)`. The card shows the new state, and counters/dots/bars drop dismissed findings.
- **AC14** A finding whose `start_line` is not a rendered new-side line of the patch appears in a separate block at the end of that file card. It is never dropped.
- **AC15** Finding comments (anchored and outside-the-diff) are hidden or shown by the same toggle that controls GitHub comments. The toggle is visible when GitHub comments or findings exist.
- **AC16** (manual) The PR description lists the subagents used and what plan-verifier checked.

P3
- **AC17** Group headers are sticky while scrolling, directly under the sticky PR header, not hidden behind it.
- **AC18** A finding comment collapses to a one-line header and expands again.
- **AC19** When the PR has no reviews, the tab shows a "Review not run yet" hint and no zero counters or dots.
- **AC20** Counters and indicators update after Run review and after Accept/Dismiss without a page reload, via query invalidation. This includes a run that finishes while the Files changed tab is open.
- **AC21** Every new user-visible string (group names, labels, toggles, hint, severity labels) comes from `client/messages/en/prReview.json`. The strings on the DiffTab lines this plan touches move there too.
- **AC22** (added 2026-11-30) Clicking a severity counter in a group header shows only that group's files with an active finding of that severity and the header reads "M of N files"; clicking it again shows all files. Finding cards are shown by default and "Hide comments" hides them.

Test evidence is added after verification (Verification Report); the planned test that covers each AC is listed in the step's Tests in §8.

## 7. Design

### Call chain

```
Client: DiffTab
  usePrSmartDiff(prId)  -> GET /pulls/:id/smart-diff   (roles, groups; ignores finding_lines)
  usePrReviews(prId)    -> selectDiffFindings -> toDiffFindings -> DiffFindingsApi (counters, dots, bars, cards)
  useFindingAction()    -> POST /findings/:id/(accept|dismiss) -> invalidates ["reviews", prId]
  usePrActiveRuns       -> a run settles -> invalidates reviews + runs (AC20)

Server: http/routes.ts  parse -> getContext -> service.smartDiff(workspaceId, prId) -> presentSmartDiff
  application/smart-diff.ts  smartDiffForPull(repo, workspaceId, prId)
    getPull (PullNotFound) ; Promise.all([getPrFiles, reviewsForPull])
    -> domain/smart-diff/policies.ts  buildSmartDiff(files, latestFindingsPerAgent(rows))
       -> classify.ts classifyFile  (rules from constants.ts)
```

Facts the design relies on (formerly "Context read"; each justifies a constraint or step below):
- `server/src/vendor/shared/contracts/brief.ts` had `SmartDiffRole = z.enum(['core','wiring','boilerplate'])`, `SmartDiffFile.finding_lines: number[]`, `pseudocode_summary` nullish, `split_suggestion`. `review-api.ts` already has `SmartDiffResponse = SmartDiff`; `findings.ts` has `Severity = CRITICAL|WARNING|SUGGESTION`. `server/test/contracts.test.ts:107` parses SmartDiff with `role: 'core'` and stays valid.
- `reviews/http/routes.ts` is legacy style (no response schema). The intent module's `http/routes.ts` + `presenter.ts` + `schemas.ts` are the modern pattern to copy (`response: {200: X}`, presenter).
- `reviews/domain/ports.ts` `ReviewsRepository`: `getPull`, `getPrFiles` (→ `PrFilePatch{path,patch}`), `reviewsForPull` (newest first, `{review, findings}`). `domain/types.ts`: `Review.agentId`, `ReviewFinding.startLine/severity/dismissedAt`. `application/service.ts`: `reviewsForPull` throws `PullNotFound`; `application/findings.ts` shows the "use case in its own file, service delegates" pattern. The service is `container.reviewService`.
- `server/src/db/schema/pulls.ts` `pr_files` has `additions`/`deletions` (not null, default 0) and no position column; the repository returns raw rows (a superset of `PrFilePatch`). Extending `PrFilePatch` with fields the row already has keeps `ReviewRepository` compiling unchanged (INSIGHTS server 2026-11-24).
- `server/.dependency-cruiser.cjs`: `domain-is-pure` allows only `domain/` + `vendor/shared` (type-only) from `^src/modules/[^/]+/domain/`, so a `domain/smart-diff/` subfolder is covered; `no-cross-module-imports`; baseline is `[]`.
- Test scaffolds: `server/test/reviews-service.test.ts` (fake-repo setup with `as never`), `reviews.it.test.ts` (route integration incl. finding actions), `routes-smoke.test.ts`.
- Client route `_components/`: `DiffTab/DiffTab.tsx` has hardcoded "Hide/Show comments", "Files changed · N files" and the toast text, and `showComments` starts false. `PrDetailView.tsx`: `onRunDone` refreshes reviews only while FindingsTab is mounted; `onRunStart` switches to the findings tab. `PrDetailHeader/styles.ts`: `position: sticky; top: 0; zIndex: 5`. `FindingCard/FindingCard.tsx`: collapsible header, severity, title, rationale, Accept/Dismiss, `onAction`, `pending`, `defaultExpanded`. `FindingsPanel.tsx`: `useFindingAction().mutate({findingId, action, prId})`.
- `client/src/components/diff-viewer/`: `DiffViewer` → `FileCard` → `CodeLine`; `comments.ts` (`lineKey`, `keysForLine`, `partitionThreads`, `DiffCommentApi` with `showComments`); `OutdatedComments` for unanchored threads; `helpers.ts` (`parsePatch`, `fileKeys`, path-keyed, so collapse state follows a file across reorder); `constants.ts` `AUTO_EXPAND_MAX_LINES = 200`; `styles.ts` `lineRowFor` sets only `background`; legacy: `DiffViewer` and `FileCard` call `useTranslations("shell")`.
- `client/src/lib/hooks/reviews.ts`: `reviewQueries` factories; `usePrReviews`, `useFindingAction` (invalidates `["reviews", prId]`), `usePrActiveRuns` (polls 4 s while non-empty), `useRunReview`; tests in `query-keys.test.ts`, `polling.test.tsx`.
- `client/src/vendor/ui/primitives/tokens.ts`: `SEV` (`c`, `bg`, `icon`) and the `Severity` type (incl. INFO), exported from `@devdigest/ui`. A runtime import from `@devdigest/ui` is fine.
- `client/messages/en/prReview.json` already has `smartDiff` (`coreLabel`, `wiringLabel`, `boilerplateLabel`, `largeTitle`, `largeBody`, `filesCount`, `findingLines`, `groupedByRole`) and `finding.*`. `en` is the only locale.
- `e2e/specs/05-pr-diff.flow.json` waits for the text `src/config.ts` on PR #482. `config.ts` does not match `*.config.*` → core, and the path stays in the card header, so the flow is unaffected.
- `.claude/skills/pr-self-review/skill-map.json` holds skill paths per file (the Skills column below).
- Process notes: INSIGHTS root 2026-11-24 (linting: `npx eslint .` in each touched package, no stale `eslint-disable`); root 2026-11-27 (PR gate + agent push: batch all edits into commits, then the user runs `/pr-self-review` once, then push; manual final step); server 2026-11-20 (JobRunner: any promise you create but don't await gets a `.catch`, none expected here); client 2026-11-25 (runtime Zod in client only from the single contract file, never the barrel; not needed here, no runtime parse planned); client 2026-11-20 (the `borderColor`/`borderLeftColor` stderr warning in FindingCard tests is pre-existing noise, now fixed, not a regression); client 2026-11-26 (`beforeEach` returning a spy: always a block body `beforeEach(() => { mock.mockReset(); })`); client 2026-11-25 (TanStack + fake timers: in fake-timer hook tests use `notifyManager.setScheduler(queueMicrotask)`); client 2026-11-20 (pnpm: client commands via `npx -y pnpm@10 …`).

### Impact map

| Package | Ring / folder | File | New / Changed | Skills (implementer set) |
|---------|---------------|------|---------------|--------------------------|
| server | vendor/shared (contract) | `server/src/vendor/shared/contracts/brief.ts` | Changed | zod |
| client | vendor/shared (sync) | `client/src/vendor/shared/contracts/brief.ts` | Changed (byte copy) | zod |
| server | domain | `server/src/modules/reviews/domain/smart-diff/constants.ts` | New | onion-architecture, typescript-expert |
| server | domain | `server/src/modules/reviews/domain/smart-diff/classify.ts` | New | onion-architecture, typescript-expert |
| server | domain | `server/src/modules/reviews/domain/smart-diff/types.ts` | New | onion-architecture, typescript-expert |
| server | domain | `server/src/modules/reviews/domain/smart-diff/policies.ts` | New | onion-architecture, typescript-expert |
| server | domain | `server/src/modules/reviews/domain/types.ts` | Changed (`PrFilePatch` + additions/deletions) | onion-architecture, typescript-expert |
| server | application | `server/src/modules/reviews/application/smart-diff.ts` | New | onion-architecture, typescript-expert |
| server | application | `server/src/modules/reviews/application/service.ts` | Changed (delegate method) | onion-architecture, typescript-expert |
| server | http | `server/src/modules/reviews/http/presenter.ts` | New | onion-architecture, typescript-expert |
| server | http | `server/src/modules/reviews/http/schemas.ts` | Changed | onion-architecture, typescript-expert |
| server | http | `server/src/modules/reviews/http/routes.ts` | Changed | onion-architecture, fastify-best-practices, typescript-expert |
| server | docs | `server/README.md` | Changed (API map) | — |
| server | tests | `server/test/smart-diff-classify.test.ts`, `server/test/smart-diff-policies.test.ts`, `server/test/reviews-smart-diff.test.ts` | New | typescript-expert |
| server | tests | `server/test/reviews.it.test.ts` | Changed (+1 case) | typescript-expert |
| client | lib/hooks | `client/src/lib/hooks/reviews.ts` | Changed | frontend-ui-architecture, react-best-practices, typescript-expert |
| client | lib/hooks tests | `client/src/lib/hooks/query-keys.test.ts`, `client/src/lib/hooks/polling.test.tsx` | Changed | react-testing-library, typescript-expert |
| client | components/diff-viewer | `findings.ts` (new), `findings.test.ts` (new), `constants.ts`, `styles.ts`, `index.ts` | New / Changed | frontend-ui-architecture, typescript-expert (+ react-testing-library for the test) |
| client | components/diff-viewer | `DiffViewer/DiffViewer.tsx`, `FileCard/FileCard.tsx`, `CodeLine/CodeLine.tsx` | Changed | frontend-ui-architecture, react-best-practices, typescript-expert |
| client | components/diff-viewer | `OutsideDiffFindings/OutsideDiffFindings.tsx` + `index.ts` | New | frontend-ui-architecture, react-best-practices, typescript-expert |
| client | components/diff-viewer tests | `DiffViewer/DiffViewer.test.tsx` | Changed | react-testing-library, typescript-expert |
| client | app route `_components` | `DiffTab/DiffTab.tsx` | Changed | frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert |
| client | app route `_components` | `DiffTab/helpers.ts`, `DiffTab/constants.ts`, `DiffTab/styles.ts` | New | frontend-ui-architecture, next-best-practices, typescript-expert |
| client | app route `_components` | `DiffTab/_components/DiffGroupHeader/DiffGroupHeader.tsx` + `index.ts` | New | frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert |
| client | app route tests | `DiffTab/helpers.test.ts`, `DiffTab/DiffTab.test.tsx` | New | react-testing-library, typescript-expert |
| client | app route `_components` | `PrDetailView/PrDetailView.tsx`, `PrDetailView/hooks/useElementHeight.ts` (new), `PrDetailHeader/PrDetailHeader.tsx` | Changed / New | frontend-ui-architecture, react-best-practices, next-best-practices, typescript-expert |
| client | messages | `client/messages/en/prReview.json` | Changed | — |

(Route paths are relative to `client/src/app/repos/[repoId]/pulls/[number]/_components/`; diff-viewer paths to `client/src/components/diff-viewer/`.)

### Constraints
- **C1.** Change the contract in `server/src/vendor/shared` first, then copy it byte-identically to `client/src/vendor/shared` (`cp -R ../server/src/vendor/shared/. src/vendor/shared/` from `client/`). Check with `scripts/check-contracts.sh`. Source: root CLAUDE.md, client CLAUDE.md Gotchas.
- **C2.** The domain ring (`reviews/domain/**`) is pure: no runtime Zod, no fastify/drizzle/npm imports; `@devdigest/shared` only via `import type`; patterns are plain `RegExp` literals (no glob library). Source: onion-architecture (`domain-is-pure`, `domain-shared-types-only`); `server/.dependency-cruiser.cjs`.
- **C3.** The route handler does parse → `getContext` → ONE use-case call → presenter. No HTTP status in domain/application; a missing PR throws the existing `PullNotFound` (→ 404 via `DOMAIN_STATUS`). The response is declared as `schema.response[200] = SmartDiffResponse`. Source: onion-architecture `references/fastify.md`, INSIGHTS server 2026-11-26 (no auth; error body `{error:{code,message,details}}`; validation → 422).
- **C4.** The application ring takes narrow ports (`Pick<ReviewsRepository, 'getPull'|'getPrFiles'|'reviewsForPull'>`), never the Container. No `new` outside `container.ts` / `index.ts`. No import from another module's folder. Source: onion-architecture, server CLAUDE.md.
- **C5.** No LLM / `llmFor` / intent call on the smart-diff path. Source: task (AC11).
- **C6.** The architecture test stays green with an empty baseline; never regenerate the baseline to hide a violation. Source: onion-architecture "Enforcement".
- **C7.** Client imports from `@devdigest/shared` are type-only. Needed values (role list, severities) are mirrored locally as `Record<SmartDiffRole|Severity, …>` / `readonly SmartDiffRole[]`. Source: INSIGHTS client 2026-11-20 (`@devdigest/shared` runtime import), frontend-ui-architecture.
- **C8.** `components/diff-viewer/**` stays presentational about text: all new strings arrive as props from DiffTab, and nothing new is added to its `useTranslations("shell")` usage. It never imports from `app/**` (import direction vendor → lib → components → app). Route-specific UI (FindingCard) is injected through a render slot. Source: INSIGHTS client 2026-11-20 (i18n in shared components, RunCostBadge), frontend-ui-architecture.
- **C9.** Server data stays in TanStack Query: new queries use a `queryOptions` factory in `lib/hooks/reviews.ts`, and query data is never copied into `useState`. Branching/derivation (selection, grouping, counting, anchoring) lives in pure `helpers.ts` / `findings.ts` with vitest tests. `"use client"` never goes on helpers/constants/styles/types. Source: frontend-ui-architecture.
- **C10.** No hardcoded UI text: every new key goes in `client/messages/en/prReview.json` (the only locale), and strings on DiffTab lines being touched move into it. Source: client CLAUDE.md, frontend-ui-architecture legacy policy.
- **C11.** Inline styles: the severity bar is a separate absolutely-positioned element (or uses per-side longhands). Never combine a border shorthand with `borderLeftColor`. Source: INSIGHTS client 2026-11-20 (React style shorthands).
- **C12.** Don't refactor legacy code you weren't asked to touch: the existing `useTranslations("shell")` in DiffViewer/FileCard, the reviews `getPrFiles` raw-row return, and the legacy route style of other reviews routes stay as they are. Source: both architecture skills' legacy policy.
- **C13.** Do not touch `platform/local-only.ts`, the `127.0.0.1` binding, helmet/rate-limit, `platform/grounding.ts`, `platform/prompt.ts`, `~/.devdigest/secrets.json`, or `docker compose down -v`. Source: root and server CLAUDE.md Do-not-touch lists.
- **C14.** Lint gate: `npx eslint .` must pass in server and client, with no stale `eslint-disable`. Client tests use block-body `beforeEach`. Source: INSIGHTS root 2026-11-24, client 2026-11-26.
- **C15.** Package managers: server uses global `pnpm`, client uses `npx -y pnpm@10`. Source: root CLAUDE.md, INSIGHTS client 2026-11-20.

## 8. Implementation plan

### S1. Extend `SmartDiffRole` to five roles in both contract copies — package: server (+ client vendor sync) · depends on: —
- **Files:** `server/src/vendor/shared/contracts/brief.ts` (changed), `client/src/vendor/shared/contracts/brief.ts` (changed, byte copy).
- **Change:** `export const SmartDiffRole = z.enum(['core', 'tests', 'wiring', 'docs', 'boilerplate']);` (display order). Nothing else in the contract changes. Copy the server folder to the client with `cp -R`, noted as a vendor sync.
- **Skills to apply:** zod.
- **Rules that must hold:** C1. Zod 3.25 API only (not v4).
- **Tests:** the existing `server/test/contracts.test.ts` SmartDiff case stays green; it is extended with `role: 'tests'` and `role: 'docs'` groups in S3's test file (`SmartDiff.parse` of presenter output).
- **Done when:** `bash scripts/check-contracts.sh` passes (from the repo root) · `pnpm typecheck` in `server/` and `npx -y pnpm@10 typecheck` in `client/` pass.

### S2. Domain: classifier, constants and smart-diff policies (test table first) — package: server · depends on: S1
- **Files:**
  - new: `server/src/modules/reviews/domain/smart-diff/constants.ts`, `classify.ts`, `types.ts`, `policies.ts`;
  - changed: `server/src/modules/reviews/domain/types.ts`;
  - new tests: `server/test/smart-diff-classify.test.ts`, `server/test/smart-diff-policies.test.ts`.
- **Change:**
  - Write `smart-diff-classify.test.ts` first: an `it.each` table of `[path, role]`.
  - `constants.ts` (the single source of patterns and both orders):
    ```ts
    import type { SmartDiffRole } from '@devdigest/shared';
    /** Precedence: first matching rule wins. core is the fallback. */
    export const CLASSIFICATION_RULES: readonly { role: Exclude<SmartDiffRole, 'core'>; patterns: readonly RegExp[] }[] = [
      { role: 'boilerplate', patterns: [/* *.lock, pnpm-lock.yaml, package-lock.json, yarn.lock, ^dist/, ^build/, (^|/)__snapshots__/, \.snap$, \.generated\., \.min\.js$ */] },
      { role: 'tests',       patterns: [/* \.(test|spec)\.tsx?$ (covers .it.test.ts), (^|/)(test|tests|__tests__)/, ^e2e/ */] },
      { role: 'wiring',      patterns: [/* (^|/)index\.[jt]s$, (^|/)[^/]+\.config\.[^/]+$, (^|/)tsconfig[^/]*\.json$, (^|/)\.eslintrc[^/]*$, (^|/)\.env[^/]*$, (^|/)docker-compose[^/]*\.ya?ml$, ^\.github/, ^\.claude/ */] },
      { role: 'docs',        patterns: [/* \.md$ (i), ^docs, (^|/)README[^/]*$ (i), (^|/)CHANGELOG[^/]*$ (i), (^|/)LICENSE[^/]*$ (i) */] },
    ];
    export const FALLBACK_ROLE: SmartDiffRole = 'core';
    /** Display order of groups (differs from precedence order). */
    export const GROUP_ORDER: readonly SmartDiffRole[] = ['core', 'tests', 'wiring', 'docs', 'boilerplate'];
    ```
    Each regex gets a comment with the glob it encodes (A6).
  - `classify.ts`: `export function classifyFile(path: string): SmartDiffRole`. Strip a leading `./`, return the first matching rule's role, else `FALLBACK_ROLE`. No other exports, so L08 can import it without HTTP.
  - `types.ts` (camelCase domain view):
    ```ts
    export interface SmartDiffInputFile { path: string; additions: number; deletions: number }
    export interface SmartDiffFileView { path: string; additions: number; deletions: number; findingLines: number[] }
    export interface SmartDiffView { groups: { role: SmartDiffRole; files: SmartDiffFileView[] }[]; split: { tooBig: boolean; totalLines: number; proposedSplits: { name: string; files: string[] }[] } }
    ```
  - `policies.ts`:
    - `latestFindingsPerAgent(rows: { review: Review; findings: ReviewFinding[] }[]): ReviewFinding[]`: rows are newest-first; keep the first row per `review.agentId ?? '∅'` (A2).
    - `buildSmartDiff(files: SmartDiffInputFile[], findings: ReviewFinding[]): SmartDiffView`:
      - classify each file and bucket it;
      - emit only non-empty buckets, in `GROUP_ORDER`, keeping input order within a group;
      - `findingLines` = unique ascending `startLine` of non-dismissed findings whose `file === path`;
      - `split = { tooBig: false, totalLines: Σ(additions+deletions), proposedSplits: [] }`.
  - `domain/types.ts`: `PrFilePatch` gains `additions: number; deletions: number`. The repository already returns rows with these, so `review.repository.ts` stays unchanged (INSIGHTS server 2026-11-24). `diff-loader.ts` keeps reading `path`/`patch` only.
- **Skills to apply:** onion-architecture (domain ring; `references/layers.md`), typescript-expert.
- **Rules that must hold:** C2, C6, C12. Precedence order ≠ display order: both live in `constants.ts` only.
- **Tests:**
  - `smart-diff-classify.test.ts` table:
    - the 3 pinned cases;
    - `pnpm-lock.yaml`, `client/package-lock.json`, `yarn.lock`, `Cargo.lock` → boilerplate;
    - `dist/a.js`, `x.min.js`, `a.generated.ts` → boilerplate;
    - `server/test/a.test.ts`, `x.it.test.ts`, `src/__tests__/a.ts`, `e2e/specs/x.json` → tests;
    - `src/index.ts`, `vitest.config.ts`, `tsconfig.build.json`, `.env.example`, `docker-compose.yml`, `.github/workflows/ci.yml` → wiring;
    - `docs/adr/1.md`, `README.md`, `client/README.md`, `CHANGELOG.md`, `LICENSE` → docs;
    - `src/config.ts`, `server/src/app.ts` → core;
    - a precedence case, `__tests__/x.md` → tests (tests beats docs);
    - `./src/a.ts` → core;
    - root-only anchoring (Q2 decision A): `client/dist/app.js` → core, `server/src/build/compile.ts` → core.
  - `smart-diff-policies.test.ts`:
    - group order is fixed regardless of input order;
    - empty roles are omitted;
    - input order is kept inside a group;
    - `finding_lines` are dedup + sorted, dismissed ones excluded, other files' findings ignored;
    - `totalLines` sum;
    - `latestFindingsPerAgent` keeps the newest per agent, keeps 2 agents, treats a null agent as one key.
- **Done when:** `pnpm exec vitest run test/smart-diff-classify.test.ts test/smart-diff-policies.test.ts` passes · `pnpm exec vitest run test/architecture.test.ts` passes (from `server/`).

### S3. Application use case, presenter and `GET /pulls/:id/smart-diff` route — package: server · depends on: S2
- **Files:**
  - new: `server/src/modules/reviews/application/smart-diff.ts`, `server/src/modules/reviews/http/presenter.ts`, `server/test/reviews-smart-diff.test.ts`;
  - changed: `application/service.ts`, `http/schemas.ts`, `http/routes.ts`, `server/README.md`, `server/test/reviews.it.test.ts`.
- **Change:**
  - `application/smart-diff.ts`:
    ```ts
    export type SmartDiffDeps = Pick<ReviewsRepository, 'getPull' | 'getPrFiles' | 'reviewsForPull'>;
    export async function smartDiffForPull(repo: SmartDiffDeps, workspaceId: string, prId: string): Promise<SmartDiffView>
    ```
    `getPull` → `throw new PullNotFound()` if missing. Then `Promise.all([getPrFiles, reviewsForPull])` → `buildSmartDiff(files, latestFindingsPerAgent(rows))`. No LLM, intent or git use.
  - `ReviewService.smartDiff(workspaceId, prId)` delegates: `return smartDiffForPull(this.repo, …)`.
  - `http/presenter.ts`: `presentSmartDiff(v: SmartDiffView): SmartDiffResponse` maps to snake_case (`finding_lines`, `split_suggestion.too_big`, `total_lines`, `proposed_splits`) and omits `pseudocode_summary`.
  - `http/schemas.ts`: `import { SmartDiffResponse } from '@devdigest/shared'; export const SmartDiffResponseSchema = SmartDiffResponse;`.
  - `routes.ts`:
    ```ts
    app.get('/pulls/:id/smart-diff', { schema: { params: IdParams, response: { 200: SmartDiffResponseSchema } } }, async (req) => {
      const { workspaceId } = await context(req);
      return presentSmartDiff(await service.smartDiff(workspaceId, req.params.id));
    });
    ```
    Add the route to the header comment. Default global rate limit (cheap read).
  - `server/README.md`: the API map reviews node gains `/pulls/:id/smart-diff`. Add one line under the diagram: "Smart Diff: role groups + finding lines of the latest review per agent; no model call."
- **Skills to apply:** onion-architecture (`references/fastify.md`, `references/zod.md`), fastify-best-practices (routes.ts), typescript-expert.
- **Rules that must hold:** C3, C4, C5, C6, C12, C13.
- **Tests:**
  - `reviews-smart-diff.test.ts` (unit, fakes like `reviews-service.test.ts`):
    - (a) PR with files of all 5 roles and zero reviews → 5 groups in order, all `finding_lines: []`, and `SmartDiff.parse(presentSmartDiff(view))` does not throw;
    - (b) two reviews of the same agent + one of another agent → only the newest per agent contribute lines, dismissed excluded;
    - (c) missing PR → rejects with `PullNotFound`, and `DOMAIN_STATUS.pull_not_found === 404`;
    - (d) the `llmFor` fake throws if called, and the test asserts it was never called.
  - `reviews.it.test.ts` (+1 case, Docker): `GET /pulls/:id/smart-diff` on the seeded PR returns 200 before any review. After the existing mock review run, the kept finding's `start_line` is in its file's `finding_lines`. An unknown uuid → 404 `pull_not_found`.
- **Done when:** `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `npx eslint .` pass in `server/` · with Docker, `pnpm exec vitest run test/reviews.it.test.ts` passes (OrbStack: `DOCKER_HOST=unix://$HOME/.orbstack/run/docker.sock TESTCONTAINERS_RYUK_DISABLED=true`).

### S4. Client data hooks: smart-diff query and refresh reviews when runs settle — package: client · depends on: S1, S3
- **Files:** `client/src/lib/hooks/reviews.ts` (changed), `client/src/lib/hooks/query-keys.test.ts` (changed), `client/src/lib/hooks/polling.test.tsx` (changed).
- **Change:**
  - Add `reviewQueries.smartDiff(prId)`: `queryOptions({ queryKey: ["smart-diff", prId] as const, queryFn: () => api.get<SmartDiffResponse>(`/pulls/${prId}/smart-diff`) })` (type-only import of `SmartDiffResponse`).
  - Add `export function usePrSmartDiff(prId) { return useQuery({ ...reviewQueries.smartDiff(prId), enabled: !!prId }); }`.
  - In `usePrActiveRuns` (for AC20 when the Files tab is open during a run): take `qc = useQueryClient()` and wrap the factory's `queryFn`. Read the previous list with `qc.getQueryData(key)`, fetch the next one, and if any previous `run_id` is gone, call `void qc.invalidateQueries({ queryKey: reviewQueries.forPull(prId).queryKey })` and `void qc.invalidateQueries({ queryKey: reviewQueries.runs(prId).queryKey })`, then return the next list. Keep `refetchInterval` unchanged. No `useEffect`.
- **Skills to apply:** frontend-ui-architecture (`references/data-and-logic.md`: queryOptions factories), react-best-practices, typescript-expert.
- **Rules that must hold:** C7, C9, C14. Existing key literals must not change.
- **Tests:**
  - `query-keys.test.ts`: `reviewQueries.smartDiff("p1").queryKey` equals `["smart-diff","p1"]`.
  - `polling.test.tsx`: the active list goes `[run1]` → `[]` and the `["reviews","p1"]` query is invalidated (spy on `qc.invalidateQueries` or check the reviews fetch is called again). The list staying `[run1]` causes no invalidation.
- **Done when:** `npx -y pnpm@10 vitest run src/lib/hooks` passes in `client/`.

### S5. diff-viewer: findings API, line bar + label, file dot, outside-diff block, default collapse — package: client · depends on: S4
- **Files:**
  - new: `client/src/components/diff-viewer/findings.ts`, `findings.test.ts`, `OutsideDiffFindings/OutsideDiffFindings.tsx`, `OutsideDiffFindings/index.ts`;
  - changed: `constants.ts`, `styles.ts`, `index.ts`, `DiffViewer/DiffViewer.tsx`, `FileCard/FileCard.tsx`, `CodeLine/CodeLine.tsx`, `DiffViewer/DiffViewer.test.tsx`.
- **Change:**
  - `findings.ts` (pure, no `"use client"`, mirrors `comments.ts`):
    ```ts
    import type { ReactNode } from "react";
    import type { Severity } from "@devdigest/ui";
    export interface DiffFinding { id: string; path: string; line: number; severity: Severity; muted: boolean }
    export interface DiffFindingsApi {
      items: DiffFinding[];
      show: boolean;                                 // same toggle as GitHub comments
      severityLabels: Record<Severity, string>;      // translated: blocker / warning / suggestion
      outsideDiffTitle: string;
      fileDotLabel: string;                          // aria-label/title of the file-header dot
      renderFinding: (f: DiffFinding) => ReactNode;  // route slot (FindingCard)
    }
    export function findingLineKey(line: number): string            // lineKey("RIGHT", line)
    export function partitionFindings(items: DiffFinding[], renderedKeys: Set<string>): { matched: Map<string, DiffFinding[]>; outside: DiffFinding[] }
    export function strongestActive(items: DiffFinding[]): Severity | null   // ignores muted; rank from constants
    ```
    `Severity` from `@devdigest/ui` includes INFO, so `severityLabels` needs an INFO entry. DiffTab supplies it with the suggestion label; the server never sends INFO.
  - `constants.ts`: `SEVERITY_RANK: Record<Severity, number>` (CRITICAL highest).
  - `styles.ts`:
    - `findingBar(color)`: absolute, left 0, top 0, bottom 0, width 3, background color;
    - `findingLabel(color)`: margin-left auto, small uppercase mono, colour from `SEV[sev].c`;
    - `fileFindingDot(color)`: 8 px circle;
    - `findingRail`, the same indent as `cs.thread`.
    The bar is its own element, so there is no border-shorthand mixing.
  - `DiffViewer`: new optional props `findings?: DiffFindingsApi` and `defaultCollapsed?: boolean`, passed through to every `FileCard`.
  - `FileCard`:
    - initial `open = !defaultCollapsed && lines <= AUTO_EXPAND_MAX_LINES`;
    - memo this file's items (`items.filter(f => f.path === file.path)`), then `partitionFindings` with the rendered keys from `keysForLine`;
    - header: if `strongestActive(fileItems)` is set, show a dot coloured by that severity with `title`/`aria-label = fileDotLabel` and `data-testid="file-finding-dot"`, placed before the existing MessageSquare counter;
    - pass `findings={matched.get(findingLineKey(ln.newNo))}` to each add/ctx `CodeLine`;
    - after the lines, when `findings.show && outside.length`, render `<OutsideDiffFindings title=… items=… render=…/>`. This also renders when `lines.length === 0` (`patch: null`), so nothing is lost.
  - `CodeLine`: new optional props `findings?: DiffFinding[]` and `findingsApi?: DiffFindingsApi`. If `strongestActive(findings)` is set: the bar element inside the row (`rowWrap` is already `position: relative`), and a right label `severityLabels[sev]` with `data-testid="line-finding-label"`. When `findingsApi.show`, render `findingsApi.renderFinding(f)` for each finding under the line, after the GitHub threads.
  - `index.ts`: add `export type { DiffFinding, DiffFindingsApi } from "./findings";` (explicit named).
- **Skills to apply:** frontend-ui-architecture (`references/components.md`: slots over flags, strings via props), react-best-practices, typescript-expert, react-testing-library (tests).
- **Rules that must hold:** C8, C9, C11, C12, C14. Never declare a component inside another component's body.
- **Tests:**
  - `findings.test.ts`: anchored vs outside (a del-only line, a line not in the patch, `patch: null`); strongest ignores muted; the key format equals `keysForLine`'s RIGHT key.
  - `DiffViewer.test.tsx` (wraps only the `shell` messages; all new strings come as props):
    - (a) a finding on an added line → label "blocker" + bar; card rendered via the slot only when `show`;
    - (b) a finding on a line outside the patch → outside block with the title;
    - (c) file dot present with an active finding, absent when only muted;
    - (d) `defaultCollapsed` → no code lines rendered until the header is clicked.
- **Done when:** `npx -y pnpm@10 vitest run src/components/diff-viewer` passes · `npx -y pnpm@10 typecheck` passes.

### S6. DiffTab: grouping, group headers, order toggle, findings wiring, empty state, sticky — package: client · depends on: S5
- **Files** (relative to the route `_components/`):
  - changed: `DiffTab/DiffTab.tsx`, `PrDetailView/PrDetailView.tsx`, `PrDetailHeader/PrDetailHeader.tsx`;
  - new: `DiffTab/helpers.ts`, `DiffTab/constants.ts`, `DiffTab/styles.ts`, `DiffTab/_components/DiffGroupHeader/DiffGroupHeader.tsx`, `DiffTab/_components/DiffGroupHeader/index.ts`, `PrDetailView/hooks/useElementHeight.ts`;
  - new tests: `DiffTab/helpers.test.ts`, `DiffTab/DiffTab.test.tsx`.
- **Change:**
  - `DiffTab/constants.ts`:
    - `ROLE_LABEL_KEY: Record<SmartDiffRole, "coreLabel"|"testsLabel"|"wiringLabel"|"docsLabel"|"boilerplateLabel">`;
    - `COLLAPSED_ROLES: ReadonlySet<SmartDiffRole> = new Set(["docs","boilerplate"])`;
    - `UNGROUPED_FALLBACK_ROLE: SmartDiffRole = "core"`.
    Type-only shared import.
  - `DiffTab/helpers.ts` (pure):
    - `selectDiffFindings(reviews: ReviewRecord[]): FindingRecord[]`: newest per `agent_id ?? "∅"`, the same rule as the server's `latestFindingsPerAgent`. Comment cross-references `server/src/modules/reviews/domain/smart-diff/policies.ts`.
    - `toDiffFindings(findings): DiffFinding[]`: `line = start_line`, `muted = !!dismissed_at`.
    - `groupFiles(files: PrFile[], sd: SmartDiffResponse): { role: SmartDiffRole; files: PrFile[] }[]`: bucket order from `sd.groups`; files looked up by path in `pr.files` order; leftovers go to the core bucket, created first if absent (A9).
    - `countFilesWithFindings(files: PrFile[], items: DiffFinding[]): number`: counts distinct paths with at least one non-muted item.
    - `reviewState(reviews: ReviewRecord[] | undefined): "loading" | "not_run" | "reviewed"`.
  - `DiffTab.tsx`:
    - hooks: `usePrComments`, `useCreatePrComment` (existing); `usePrReviews(prId)`, `usePrSmartDiff(prId)`, `useFindingAction()`; `t = useTranslations("prReview")`;
    - local state: `showComments` (existing) and `order: "grouped" | "original"` (default grouped);
    - build `findingsApi`:
      - `items` derived during render (no state copy);
      - `renderFinding = (f) => <FindingCard f={byId.get(f.id)!} defaultExpanded pending={action.isPending && action.variables?.findingId === f.id} onAction={(act) => action.mutate({ findingId: f.id, action: act, prId: prId! })} repoFullName={repoFullName} headSha={headSha} />`, reusing the route's FindingCard (allowed: same route), so the collapse-to-one-line comes from it (AC18);
      - `severityLabels` from `t("smartDiff.severity.CRITICAL")` etc.
    - Header right: the order toggle (`groupedByRole` / `originalOrder`) when smart-diff data is present, and the comments toggle when `commentCount + activeFindings > 0` (label `diffTab.showComments` / `diffTab.hideComments` with `{count}`). Header text: `diffTab.filesChanged {count}`. When `reviewState === "not_run"`, a muted `smartDiff.reviewNotRun` hint replaces counters (AC19).
    - Grouped mode: for each group, a `<section>` with `<DiffGroupHeader label count filesWithFindings={reviewed ? n : null} findingsLabel stickyTop />` and `<DiffViewer files commenting findings={findingsApi} defaultCollapsed={COLLAPSED_ROLES.has(role)} />`. Original mode: a single `<DiffViewer files={files} …/>`.
    - Toast fallback text → `diffTab.commentPostFailed`.
    - New optional props: `repoFullName?: string | null`, `headSha?: string | null`, `stickyTop?: number`.
  - `DiffGroupHeader` (presentational, `"use client"` not needed unless it has handlers; no `useTranslations`):
    - `position: sticky; top: stickyTop ?? 0; zIndex: 4` (below the PR header's 5), opaque background;
    - role label;
    - when `filesWithFindings > 0`, a dot + number with `aria-label = findingsLabel`, `data-testid="group-finding-count"`, placed before `filesCount` text.
  - `PrDetailView/hooks/useElementHeight.ts`: `useElementHeight<T extends HTMLElement>(): [React.RefCallback<T>, number]`. Uses ResizeObserver and returns 0 when `typeof ResizeObserver === "undefined"` (jsdom).
  - `PrDetailHeader`: accept a `ref?: React.Ref<HTMLDivElement>` prop (React 19 ref-as-prop) and put it on its sticky root. No wrapper div: a wrapper would break `position: sticky`.
  - `PrDetailView`: measure the header and pass `stickyTop={headerHeight}`, `repoFullName`, `headSha={pr.head_sha}` to `DiffTab`.
- **Skills to apply:** frontend-ui-architecture (sub-part → `DiffTab/_components/`; helpers + test; page composes), react-best-practices (derive during render, no inner components), next-best-practices (`"use client"` only on component files; next-intl v3 API), typescript-expert, react-testing-library (tests).
- **Rules that must hold:** C7, C8, C9, C10, C11, C12, C14. Do not import other routes' `_components`. No `fetch`/`api` in components.
- **Tests:**
  - `helpers.test.ts`:
    - `selectDiffFindings`: newest per agent, two agents, null agent;
    - `groupFiles`: order from response, leftovers → core, PR order within a group;
    - `countFilesWithFindings`: counts files not findings, ignores muted;
    - `reviewState`.
  - `DiffTab.test.tsx` (mock fetch or the hooks; `NextIntlClientProvider` with `{ prReview, shell }`):
    - (a) five group headers in order with labels and file counts, lock file under Boilerplate (AC1/AC2);
    - (b) docs/boilerplate files collapsed, a small core file expanded (AC3);
    - (c) with reviews: group counter = number of files with findings, file dot present (AC4/AC5);
    - (d) after clicking Show comments, the finding title + rationale appear under the right line, and clicking the card header collapses it to one line (AC6/AC18);
    - (e) Original order toggle → files in GitHub order, no group headers; toggle back (AC7);
    - (f) Dismiss calls `POST /findings/:id/dismiss` with the right id (AC13);
    - (g) `[]` reviews → "Review not run yet" and no counters (AC19);
    - (h) Hide comments hides finding cards and the outside block; bars and labels stay (AC15).
- **Done when:** `npx -y pnpm@10 vitest run "src/app/repos/[repoId]/pulls/[number]/_components/DiffTab"` passes · `npx -y pnpm@10 typecheck` passes.

### S7. i18n keys — package: client · depends on: — (land together with S6; S6 tests read these keys)
- **Files:** `client/messages/en/prReview.json` (changed).
- **Change:**
  - In `smartDiff` add:
    - `testsLabel` "Tests", `docsLabel` "Docs";
    - `originalOrder` "Original order";
    - `filesWithFindings` "{count} files with findings";
    - `fileHasFindings` "Has review findings";
    - `reviewNotRun` "Review not run yet";
    - `findingsOutsideDiff` "Findings on lines outside this diff";
    - `severity: { CRITICAL: "blocker", WARNING: "warning", SUGGESTION: "suggestion", INFO: "info" }`.
  - Add a new `diffTab` object: `filesChanged` "Files changed · {count} files", `showComments` "Show comments ({count})", `hideComments` "Hide comments ({count})", `commentPostFailed` "Couldn't post the comment to GitHub.".
  - Keep the existing keys (`groupedByRole` is reused as the "grouped" toggle label).
- **Skills to apply:** — (JSON).
- **Rules that must hold:** C10. Valid JSON (`jq . client/messages/en/prReview.json`).
- **Tests:** covered by S6's DiffTab tests (they render translated text).
- **Done when:** `jq -e '.smartDiff.testsLabel and .smartDiff.docsLabel and .diffTab.filesChanged' client/messages/en/prReview.json` · S6 tests green.

### S8. Full verification and manual demo steps — package: all touched · depends on: S1–S7
- **Files:** none new.
- **Change:** run the Verification table below in order and fix anything red. Then, by hand in the browser (`./scripts/dev.sh`), on the user's existing test PR in their fork:
  - Files changed shows the groups; no model request appears in the server log;
  - Run review → the counters appear without reload, also when switching to Files changed during the run;
  - Accept/Dismiss update the dots;
  - sticky headers sit under the PR header.
  Optional: e2e flow `05-pr-diff` (needs the stack).
- **Skills to apply:** —
- **Rules that must hold:** C6, C14, C15.
- **Tests:** —
- **Done when:** every Verification command passes. Final manual steps (out of scope for the implementer): commit everything, the user runs `/pr-self-review` once (INSIGHTS root 2026-11-27), record the demo video, open the PR whose description lists the subagents used and what plan-verifier checked (AC8, AC16).

### Contracts & migrations
- `server/src/vendor/shared/contracts/brief.ts` `SmartDiffRole` → 5 values, then a byte copy to `client/src/vendor/shared/contracts/brief.ts`; check with `bash scripts/check-contracts.sh`. reviewer-core reads the server copy and has no SmartDiff usage, so reviewer-core is untouched.
- No DB migration: `pr_files.additions/deletions` already exist.

### Verification

| Package | Commands (in this order) |
|---------|--------------------------|
| repo root | `bash scripts/check-contracts.sh` |
| server | `pnpm typecheck` · `pnpm exec vitest run --exclude '**/*.it.test.ts'` · `pnpm exec vitest run test/architecture.test.ts` · `npx eslint .` · with Docker: `pnpm exec vitest run test/reviews.it.test.ts` |
| client | `npx -y pnpm@10 typecheck` · `npx -y pnpm@10 test` · `npx eslint .` |
| reviewer-core | not touched, nothing to run |

## 9. Risks & open points

Open questions: none (Q1 and Q2 are resolved, see §3). Manual items still open: AC8 and AC16 (demo video, PR description). Nothing in this spec is verified yet (see Status).

### Risks
- **R1.** The "latest review per agent" rule exists twice (server `latestFindingsPerAgent`, client `selectDiffFindings`). Mitigation: the client never shows server `finding_lines`, so a drift can't produce mismatched UI. Both have pinned tests; cross-reference comments.
- **R2.** The `pr_files` reads have no ORDER BY, so the in-group order from the server is heap order. Mitigation: the client orders within groups by `pr.files`. API consumers relying on order are out of scope.
- **R3.** The sticky offset depends on the measured PR header height (ResizeObserver; 0 in jsdom). Mitigation: verify in the browser (S8). The fallback `top: 0` stays usable with z-index below the header.
- **R4.** Wrapping `usePrActiveRuns.queryFn` changes a widely used hook. Mitigation: key literals unchanged and pinned by `query-keys.test.ts`; existing polling tests must stay green.
- **R5.** `FindingCard` reused inside the diff brings category, confidence and the file link; it's heavier than needed but keeps one finding UI. If architecture-reviewer prefers a slimmer copy, it can live in `DiffTab/_components/` without changing the diff-viewer slot API.
- **R6.** Root-anchored globs (A6/Q2) can classify nested build output (`client/dist/…`) as core. Pinned in the test table; revisit in L08.

### Out of scope
- Architecture and security review (separate agents: architecture-reviewer ∥ plan-verifier after the implementer).
- Creating a test PR (the user already has one), recording the demo video, opening the PR, the `/pr-self-review` run: manual final steps only.
- LLM `pseudocode_summary`, a real `split_suggestion` / proposed splits, the L08 prompt pre-filter.
- Refactoring the legacy `useTranslations("shell")` in DiffViewer/FileCard, adding ORDER BY to `pr_files` reads, migrating other reviews routes to response schemas.

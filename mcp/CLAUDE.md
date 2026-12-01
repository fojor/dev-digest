# mcp — devdigest MCP server (stdio): lets a coding agent list review agents, run one on a PR and read findings/conventions. A thin HTTP client of the local API; no DB, no server imports.

## Stack
TypeScript 5.7 · `@modelcontextprotocol/sdk` ~1.32 (v1) · Zod 3.25 · vitest 2 · tsx (no build) · **npm** (package-lock.json, not pnpm)

## Commands
- `npm ci` · `npm run typecheck` · `npx eslint .` · `npm test` · single test: `npx vitest run <path>`
- `npm run start` — run the stdio server (`tsx --tsconfig tsconfig.json src/index.ts`)
- Manual: `npx tsx test/live.smoke.ts <owner/name> <pr>` against a running stack (`./scripts/dev.sh`); `--run <agentId>` starts a paid review

## Map
- src/index.ts — composition root (config → api client → resolver → server → stdio); src/server.ts — registers the 5 tools in a fixed order; src/instructions.ts — static `instructions`
- src/tools/* — one file per tool (`name`, `description`, `inputSchema`, `annotations`, `handler(deps)`); support.ts `guarded` turns any throw into an `isError` result
- src/api/client.ts — typed fetch client (safeParse with `@devdigest/shared`); resolve.ts — `owner/name` → repo id, PR number → PR uuid (caches); run-events.ts — SSE parser
- src/wait.ts — wait loop: polling is authoritative, SSE is progress + early wake-up
- src/errors.ts — error classes + the single message table (spec §4.7); src/format/* — pure result shaping (findings, conventions, 30k-char budget)
- test/helpers — fake API (`fetch` stub), virtual clock, fixtures; test/live.smoke.ts — manual only

## Conventions
- All documentation is written in English (CLAUDE.md, README, INSIGHTS, code comments)
- Pure core, I/O at the edge: `format/*` and `errors.ts` do no I/O; handlers get one `ToolDeps` bag built only in `index.ts`
- Results are compact one-line JSON in a single text item; errors are plain text `"<what happened>. Next: <step>."`; no `outputSchema`
- Tests are hermetic: injected `fetch`, injected `now`/`sleep` (no real sleeps)

## Gotchas
- stdout is the protocol channel: no `console.log`, logs go to stderr as JSON lines (ESLint `no-console` allows only `error`/`warn`)
- No `server/`, `client/` or `reviewer-core/` changes belong to this package; contracts are read through the `@devdigest/shared` alias, never copied. A change in `server/src/vendor/shared/**` triggers the mcp suite
- Polling `GET /pulls/:id/runs` is authoritative; the server's SSE buffer is in memory and an unknown run's stream never ends, so never wait on SSE alone
- Never map `"zod/*"` in `tsconfig.json` paths: the SDK then sees two zod type copies and `registerTool` fails with TS2589
- SDK v1 only: v2 needs zod >= 4.2 while the repo pins Zod 3. v1 gets fixes until about late January 2027; migrate when the repo Zod pin moves
- `run_agent_on_pr` starts a paid LLM run; it takes an agent id only (validated against `GET /agents` before the POST), joins an in-flight run of the same agent, and never cancels the server run on abort/timeout
- PR-derived text (findings, summaries, conventions, run errors) is untrusted: return it only as JSON string values, never in `instructions`, descriptions or log lines

## Do not touch
- `instructions.ts` limits (<= 7 lines, <= 750 chars) and tool/param description limits: asserted in `test/server.test.ts` (token economy)
- The fs / child_process / os import ban in `src/**` and the two-env-var rule (`DEVDIGEST_API_URL`, `DEVDIGEST_MCP_RUN_TIMEOUT_MS`); never read `~/.devdigest/secrets.json` or `.env*`

## Read when
- Before changing a tool or the wait loop → read ../docs/features/devdigest-mcp/spec.md and README.md ("SDK notes")
- Before changing an API call → read ../server/README.md ("API map")
- Before editing anything here → read INSIGHTS.md

## Insights
This package's lessons live in INSIGHTS.md (append-only, 7 sections). Hooks handle reading at the start and the wrap-up at the end; selection rules, format and writing — skill `engineering-insights` (`/engineering-insights`, `/engineering-insights review`).
An entry that fired twice → move it to Gotchas and mark it in INSIGHTS with a new entry `(→ CLAUDE.md)`.

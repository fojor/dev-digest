# @devdigest/mcp — DevDigest for coding agents (MCP, stdio)

A local MCP server that lets an agent such as Claude Code use DevDigest: list the review
agents, run one on a pull request, read the verdict and findings, and look up a repo's accepted
conventions. It gives **results, not operations**: flat arguments, concise responses, and every
error names the next step.

It is a thin HTTP client of the local DevDigest API (`server/`, :3001). It imports nothing from
`server/` except the Zod contracts, through the `@devdigest/shared` alias. No server changes.

```mermaid
flowchart LR
  CC["Claude Code"] -->|"stdio JSON-RPC"| MCP["mcp/src/index.ts"]
  MCP -->|"fetch (loopback only)"| API["server/ :3001"]
  MCP -. "contracts via alias" .-> SH["server/src/vendor/shared"]
```

## Tools

Registered in this fixed order. Only `run_agent_on_pr` writes (it starts a paid LLM run).

| Tool | Input | Returns |
|------|-------|---------|
| `list_agents` | `include_disabled?` | `{ agents: [{ id, name, description, provider, model, enabled? }], hint? }` — enabled agents only by default |
| `run_agent_on_pr` | `repo` ("owner/name"), `pr_number`, `agent` (id from `list_agents`), `min_severity?` | one `RunResult`: `verdict`, `score`, `summary`, `counts`, `total`, `findings[]` (20 max), `next_offset`, `hint?`; blocks until the run ends |
| `get_findings` | `repo`, `pr_number`, `agent_id?`, `run_id?`, `min_severity?`, `limit?` (1-50), `offset?`, `detail?` | `{ repo, pr_number, runs: RunResult[], truncated?, hint? }` — latest run per agent; also the way to recover a backgrounded or timed-out run |
| `get_conventions` | `repo`, `limit?` (1-100), `offset?` | `{ repo, scan, scanning, total, pending, conventions: [{ rule, category, evidence }], next_offset, hint? }` — accepted conventions only; never starts a scan |
| `get_blast_radius` | `repo`, `pr_number` | a PR's blast radius from the prebuilt repo-intel index: changed symbols, callers (file:line), endpoints and crons, counts, `degraded` + `reason` (+ a resync `hint`); same map as `GET /pulls/:id/blast` |

Example sequence the instructions steer the model towards:

```
list_agents {}
run_agent_on_pr { "repo": "acme/payments-api", "pr_number": 3, "agent": "<id from list_agents>" }
get_findings { "repo": "acme/payments-api", "pr_number": 3, "min_severity": "CRITICAL", "detail": true }
```

`run_agent_on_pr` joins an in-flight run of the same agent on the PR instead of starting a
duplicate (`joined_existing_run: true`). A disabled, unknown or non-uuid `agent` is rejected
before anything is posted. The `hint` of a finished run tells the model to call `get_findings`
with `detail:true` (and `min_severity:'CRITICAL'` when there is a critical finding), because the
default rows carry only titles.

Dismissed findings are excluded and counted in `dismissed`. A response never exceeds 30,000
chars; if it would, rows are dropped from the end and `truncated` / `next_offset` are set.

## Setup for Claude Code

1. Install the deps once (the MCP is optional for the web flow, so `./scripts/dev.sh` does not do it):
   `npm ci --prefix mcp`
2. Start the stack the tools talk to: `./scripts/dev.sh`
3. The repo root `.mcp.json` registers the server for the project. Open Claude Code in the repo
   root and approve the project server when prompted. Check with `claude mcp list` (it should show
   `devdigest` connected).

`.mcp.json` launches `mcp/node_modules/.bin/tsx --tsconfig mcp/tsconfig.json mcp/src/index.ts` with
paths relative to the repo root (no build step, so there is no stale `dist/` after a pull).

**Fallback if your client does not start project servers from the repo root** — register it locally
with absolute paths and do not rely on `.mcp.json`:

```sh
claude mcp add devdigest -- <abs path>/mcp/node_modules/.bin/tsx \
  --tsconfig <abs path>/mcp/tsconfig.json <abs path>/mcp/src/index.ts
```

Other clients (Cursor, Claude Desktop) take the same command, args and env in their own config.

## Configuration

Only two environment variables are read. Nothing else: no files, no secrets.

| Variable | Default | Rule |
|----------|---------|------|
| `DEVDIGEST_API_URL` | `http://127.0.0.1:3001` | host must be `127.0.0.1`, `localhost` or `::1`, otherwise startup prints a message to stderr and exits non-zero |
| `DEVDIGEST_MCP_RUN_TIMEOUT_MS` | `900000` (15 min) | integer, 60000-3600000; on timeout the call returns `status:'running'` and a `get_findings` hint (not an error) |

## Errors

Every failure is an `isError: true` text of the form `"<what happened>. Next: <step>."`. The
mapping lives in `src/errors.ts` (one table, tested row by row). Examples: API not reachable
(names the URL and `./scripts/dev.sh`), repo not added in the UI (lists known repos), PR not found
(lists known numbers), agent not an id / unknown / disabled (`list_agents`), review rate limit
(10 runs/min, `retry-after`), provider key missing (Settings). Inside `get_findings`, a failed or
cancelled run is one entry of `runs` with `error` and `hint`, not an `isError`, because the other
agents' results are still valid.

## Token budget

`instructions` is at most 7 lines / 750 chars; tool descriptions are one sentence (200 chars max);
parameter descriptions 60 chars max; no `outputSchema`, resources or prompts; the whole
`tools/list` result is at most 5,000 chars (`test/server.test.ts` asserts all of this). To measure
it in Claude Code: run `/context` with `ENABLE_TOOL_SEARCH=false` and read the devdigest MCP tools
line (target: about 1,500 tokens or less). With the default setting only the tool names and the
instructions are loaded up front.

## Development

```sh
cd mcp
npm ci
npm run typecheck && npx eslint . && npm test     # what mcp.yml runs
npm run start                                     # run the stdio server on its own (Ctrl+C or EOF to stop)
npx @modelcontextprotocol/inspector npm run start # manual poking through the Inspector UI
npx tsx test/live.smoke.ts <owner/name> <pr>      # needs ./scripts/dev.sh; add --run <agentId> to start a paid review
```

`npm run start` is the same server `.mcp.json` launches. It speaks JSON-RPC over stdio, so after
start it prints only `{"level":"info","msg":"devdigest-mcp ready",…}` to stderr and then waits
silently for requests on stdin; that is not a hang. It exits when stdin closes. To try it by hand,
pipe one request in:

```sh
echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"probe","version":"0"}}}' | npm run --silent start
```

Tests are hermetic: the API is an injected `fetch` stub (`test/helpers/fake-api.ts`), time is
virtual (`test/helpers/clock.ts`, no real sleeps), and `test/stdio.smoke.test.ts` spawns the real
entry. `test/live.smoke.ts` is manual and never runs in CI.

## SDK notes

Spike results (S1/S7), recorded on `@modelcontextprotocol/sdk` 1.32.2 with zod 3.25.76:

- **Pin:** SDK v1 (`~1.32.2`) with zod `^3.25`. SDK v2 needs zod >= 4.2, so it is blocked while the
  repo pins Zod 3. v1 gets fixes only until about late January 2027; migrate when the repo-wide
  Zod pin moves.
- **API as expected:** `registerTool(name, { title?, description?, inputSchema?, outputSchema?,
  annotations?, _meta? }, cb(args, extra))`; `instructions` goes in the second constructor
  argument; `InMemoryTransport.createLinkedPair()` lives in `@modelcontextprotocol/sdk/inMemory.js`;
  progress sent through `extra.sendNotification({ method: 'notifications/progress', params:
  { progressToken, progress, message } })` with `extra._meta.progressToken` reaches the client's
  `onprogress`; with no resources or prompts registered, `getServerCapabilities()` has `tools` only.
- **Q7 (schema-invalid call):** on 1.32 a call that fails the input schema is returned as a normal
  result with `isError: true` and an "Invalid arguments" text, not as a JSON-RPC `-32602` error
  (pinned in `test/sdk-contract.test.ts` and `test/server.test.ts`). So there was no need to relax
  schemas with `z.coerce`.
- **Q6 (tsx and the zod mapping):** `tsx --tsconfig mcp/tsconfig.json` applies the `zod` path
  mapping to the files under `server/src/vendor/shared` too, so there is a single zod instance at
  runtime (checked with `Agent instanceof z.ZodType` from both the repo root and `mcp/`). CI relies
  on the matching alias in `vitest.config.ts`.
- **Q1 (relative paths in `.mcp.json`):** the exact command from `.mcp.json` works when started
  from the repo root (initialize and tools/list over stdio were checked by hand). Whether Claude
  Code starts project servers with cwd = repo root was not verified from this repo; if it does not,
  use the `claude mcp add` fallback above.
- **TypeScript gotcha (TS2589):** do not map `"zod/*"` in `tsconfig.json` `paths`. With both
  `"zod"` and `"zod/*"` mapped, the SDK's `registerTool` sees two copies of the zod types and
  `tsc` fails with "Type instantiation is excessively deep" on every call. Only the bare `"zod"`
  mapping is kept (the contracts import nothing but `zod`).

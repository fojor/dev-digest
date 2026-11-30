# devdigest-mcp: how to build a small, cheap MCP server (M4)

**Date:** 2026-11-30 · **Branch/commit:** lab-03 @ 9f1c20b · **Status:** research, no code yet

DevDigest needs a local **stdio** MCP server with five tools: `list_agents`, `run_agent_on_pr`, `get_findings`, `get_conventions`, and a stub `get_blast_radius`.

## Decisions at a glance

- **SDK:** build it on `@modelcontextprotocol/sdk` **1.32.x**, which declares `zod ^3.25 || ^4.0` and so fits our Zod 3.25 pin.
  - SDK v2 (`@modelcontextprotocol/server` 2.x) requires `zod ^4.2`. With Zod 3 it installs and typechecks, then fails at the first `tools/list` ([upgrade guide](https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2.md)).
  - v1 receives fixes for at least 6 months after v2 was released on 2026-07-27.
- **Thin HTTP client:** the MCP server is a new package that calls the Fastify API on `127.0.0.1:3001`. It does not import server services.
  - Review runs, the RunBus and the DI container live inside the server process.
  - `platform/local-only.ts` already expects "the MCP server" as a client that sends no `Origin` header.
- **Token cost:** at session start the server costs only its tool names plus its `instructions`. Claude Code's tool search is on by default, and each description and schema loads only when Claude searches for that tool.
- **Long runs:** `run_agent_on_pr` **blocks until the review is done** and returns compact findings, sending progress notifications while it waits.
  - Claude Code moves a call that runs longer than 2 min to the background. The call keeps running and its result arrives later as a task notification, so blocking is safe there.
  - `get_findings` is keyed by **PR** (`repo` + `pr_number`), not by `run_id`. It is the recovery path when the result was lost or the agent never saw a `run_id`, and it also serves detail queries.

## 1. What a new chat actually pays for

Claude Code docs ([code.claude.com/docs/en/mcp](https://code.claude.com/docs/en/mcp)) describe two loading modes:

| Mode (`ENABLE_TOOL_SEARCH`) | What loads at session start |
|---|---|
| unset / `true` (default) | Tool **names** + server **`instructions`** only. Descriptions and schemas are loaded on demand via tool search. |
| `auto` / `auto:N` | Everything upfront until MCP definitions reach 10% (or N%) of the context window, then tool search takes over. |
| `false` | All definitions upfront. |

- Tool search works on Opus 4 / Sonnet 4 / Haiku 4.5 and later. Older models load all definitions upfront.
- Server `instructions`, and any tool description that is loaded upfront, are **truncated at 4,096 chars**.
- A description fetched via tool search is capped at 16,384 chars. The search matches only within the shorter limit, so the keywords that distinguish a tool must come first.
- `_meta["anthropic/alwaysLoad"]: true` on a tool forces it upfront. That costs tokens in every session, so we don't use it.
- On connect, Claude Code also calls `resources/list` and `prompts/list`. How these surface in context is not documented, so we expose **no resources or prompts** in v1.

Output limits:
- Claude Code warns above **10k tokens** per result.
- Its default cap is **25k tokens** (`MAX_MCP_OUTPUT_TOKENS`).
- Results over 50k chars are saved to a file and only the path enters the context.

**Budget estimate (not from a source):** a tool with a one-sentence description and 2–4 short parameters costs about 100–300 tokens. Five tools are about 0.5–1.5k tokens even with tool search off. The real risk is **response size**, which comes mostly from `get_findings`.

### Token rules for this server
1. **Server `instructions` of 3–5 lines** saying what DevDigest is, the workflow (`list_agents` → `run_agent_on_pr` → `get_findings`), that ids come from earlier calls, and that `get_blast_radius` is not implemented yet. This text is what the model sees in every chat, so it must make the tools findable by search.
2. **One-sentence tool descriptions**, keyword-first. Workflow hints go in `instructions`, not into every description.
3. **Flat, small input schemas:** strings and numbers with a `.describe()` of a few words. No nested objects. Small enums only where they constrain the value, such as severity.
4. **No `outputSchema`.** It enlarges every definition, and an LLM-only client does not need it. Return compact text or JSON.
5. **Compact responses by default with drill-down:** ids plus one-line rows, and a `detail` flag or an id parameter for the full body. Anthropic reports concise responses at about 1/3 the tokens of detailed ones ([Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents)).
6. **Deterministic tool order** in `tools/list`, which helps prompt-cache hits (spec 2026-07-28). Use a static tool list, with no `list_changed` tricks.
7. **Measure it:** connect the server and run `/context` in Claude Code before and after.

The "code execution with MCP" approach ([Anthropic](https://www.anthropic.com/engineering/code-execution-with-mcp)), which saved 98.7% in their example, targets setups with hundreds of tools. With five tools it isn't worth it.

## 2. Tool design best practices (applied)

Sources: the [MCP spec 2026-07-28, Tools](https://modelcontextprotocol.io/specification/latest/server/tools), its [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog), and the Anthropic tools post.

- **Names:** use `snake_case`, 1–128 chars from `[A-Za-z0-9_.-]`. Claude Code already shows tools as `mcp__devdigest__<tool>`, so we skip a `devdigest_` prefix.
- **Few, well-scoped tools:** five is already small. Keep `run_agent_on_pr` and `get_findings` separate, because their lifecycles differ.
- **Parameter names that say what they are:** `run_id`, `pr_number` and `repo` (`owner/name`) rather than `id`. Accept human-friendly identifiers and resolve the uuids inside the server.
- **Errors:** a business error is a normal result with `isError: true` and an actionable message, for example "Run abc is still running (started 40s ago). Call get_findings again in ~30s." JSON-RPC errors are reserved for protocol faults. Map the API's `{ error: { code, message } }` into that text.
- **Annotations:** set `readOnlyHint: true` on the four read tools. Set `run_agent_on_pr` to `readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true`, because it calls an LLM and GitHub. The hint defaults come from memory of the spec and were not re-verified.
- **stdio logging:** log to **stderr only**. A stray `console.log` corrupts the protocol on stdout. MCP protocol-level logging is deprecated in 2026-07-28.
- **Long-running work: block, don't poll.** Tasks is now an optional extension (`io.modelcontextprotocol/tasks`), and SDK v2 dropped the experimental API. The spec's "stateful tools" pattern (return a handle, poll with it) is the alternative we rejected. Every empty poll is an extra tool call and result in the context, while one blocking call costs one round trip. Claude Code's documented behaviour ([MCP docs](https://code.claude.com/docs/en/mcp), "Automatic backgrounding of long tool calls"; the middle of that page was read as a summary, not verbatim):
  - After `CLAUDE_CODE_MCP_AUTO_BACKGROUND_MS` (~2 min) a main-conversation call moves to the background **instead of blocking the session**. It keeps running and its result arrives as a **task notification**.
  - Subagent calls are never backgrounded; the subagent just waits. `claude -p` doesn't background unless `CLAUDE_AUTO_BACKGROUND_TASKS=1`.
  - `MCP_TOOL_TIMEOUT` defaults to about 28 h. The stdio idle timeout (`CLAUDE_CODE_MCP_TOOL_IDLE_TIMEOUT`) is 30 min and resets on any **progress notification**, so the handler must send progress, for example on each run event.
  - **Caveats.** A backgrounded call does not survive exiting Claude Code. While the call is in flight the model does not know the `run_id`, because the docs don't say what it receives at background time. Other clients (Cursor, Claude Desktop) may cut a long call at their own timeout. Progress notifications help only if the client resets its timeout on progress, which is unverified. All three are covered by `get_findings` keyed by PR (§3): the review is persisted in the DB regardless.
- **Prompt injection:** findings, conventions and PR text are derived from PR content, which is untrusted. Return them as data and never echo them into `instructions`.

## 3. The five tools against today's API

The API identifies everything by uuid. The MCP server resolves `owner/name` + `pr_number` by calling `GET /repos`, matching `full_name`, then calling `GET /repos/:id/pulls` and matching `number`.

| Tool | Input (proposed) | API calls | Output (default, compact) |
|---|---|---|---|
| `list_agents` | `{ include_disabled?: boolean }` | `GET /agents` | `id · name · provider/model · enabled · strategy`. Drop `system_prompt`, which is large. |
| `run_agent_on_pr` | `{ repo: "owner/name", pr_number, agent_id?, all?: boolean, min_severity? }` | resolve ids → `POST /pulls/:id/review` `{agentId}` or `{all:true}` → wait on `GET /runs/:id/events` (SSE) per run, polling `GET /pulls/:id/runs` as a fallback → `GET /pulls/:id/reviews` | **Blocks until every started run is `done`/`failed`/`cancelled`.** Sends a progress notification on each run event. Returns the same compact shape as `get_findings`, one block per run, with `run_id`. A `failed` run returns its `error`, for example a missing API key. |
| `get_findings` | `{ repo: "owner/name", pr_number, agent_id?, run_id?, min_severity?: CRITICAL\|WARNING\|SUGGESTION, limit?=20, offset?, detail?: boolean }` | resolve PR → `GET /pulls/:id/runs` (newest first, status/error) → `GET /pulls/:id/reviews`, filter by the chosen `run_id`s | Without `run_id`: the **latest run per agent** on the PR (or only `agent_id`'s). With `run_id`: that run. A run still `running` returns its status instead of findings. Header: status, verdict, score, counts by severity. Rows: `id · SEVERITY · category · file:start-end · title`. With `detail`, add rationale and suggestion. |
| `get_conventions` | `{ repo: "owner/name", status?: accepted\|all }` | `GET /repos/:id/conventions` | `rule · category · evidence_path:line`, accepted only by default, plus the scan date. |
| `get_blast_radius` | `{ repo: "owner/name", pr_number?, changed_files?: string[] }` | none (stub) | `isError: false`, "not implemented yet (M4)". The input mirrors the facade `getBlastRadius(repoId, changedFiles)`. |

### Gaps in the API (decide before implementation)
1. ~~No route maps a `run_id` to its PR.~~ **Resolved by design:** both review tools take `repo` + `pr_number`, which is exactly how `/pulls/:id/runs` and `/pulls/:id/reviews` are keyed. The agent needs no ids between calls, and after a restart it only has to know which PR was reviewed. `GET /runs/:id` is optional.
2. **No lookup by `owner/name#number`.** Client-side matching works, but `GET /repos/:id/pulls` can trigger a GitHub sync, which is slow and may retry.
   - A thin `GET /pulls/lookup?repo=&number=` would make this reliable.
3. **No server-side severity, run or pagination filter on `GET /pulls/:id/reviews`.** The response is unbounded and includes every historical run. The M1 roadmap item "severity filter" is not on the server.
   - The MCP server can filter in process for now. A filtered route would save bandwidth, but tokens are the same either way.
4. **A missing LLM key does not fail the POST.** The run fails in the background and sets `error`.
   - Pre-flight with `GET /settings/secrets-status` (shape not verified), or simply report the `failed` status from polling.
5. **No blast-radius route.** Only the in-process facade exists, and the public `BlastRadius` Zod contract (in `contracts/brief.ts`) is planned for M5.
   - The stub's input (`repo` + `changed_files` or `pr_number`) keeps both future paths open.
6. `POST /pulls/:id/review` is rate-limited to 10/min. There is no visible guard against duplicate runs on the same PR.
7. `agentId` given for a *disabled* agent appears to run anyway. This is unverified.

## 4. Package shape (fits repo conventions)

- New folder `mcp/` with its own `package.json` + lockfile. There is no workspace. Use **npm**, like the other non-app packages `reviewer-core/` and `e2e/`.
- Set `"type": "module"` and name it `@devdigest/mcp`. Use the tsconfig ES2022 / Bundler / strict settings and vitest 2.
- Reuse the vendored contracts through the `@devdigest/shared` alias, the same way reviewer-core does, to parse API responses. Map `zod` to the package's own Zod 3.25.
- Entry point: `McpServer` + `StdioServerTransport`. Register through `server.registerTool(name, { description, inputSchema, annotations }, handler)`, and check the exact v1 signature against the 1.x README.
- **Tests:** use the v1 `InMemoryTransport.createLinkedPair()` + `Client`, plus a stubbed `fetch`. Use `npx @modelcontextprotocol/inspector` for manual checks.
- **Registration:** a project `.mcp.json` entry (`command: node`, `args: ["mcp/dist/index.js"]`) or `claude mcp add devdigest -- …`.
- **CI:** a new path-filtered workflow, like the six existing ones.

## Open questions / unverified
- The exact v1 `registerTool` signature with Zod 3.25 raw shapes, and v1 `InMemoryTransport` usage.
- Whether `outputSchema` counts toward deferred-tool cost, and how Claude Code surfaces resources and prompts.
- The default values of the annotation hints, which come from memory of the spec.
- The shapes of `ConventionStatus`, `ChangedSymbol` and `/settings/secrets-status`.
- Typical review duration. The only figure is in root `INSIGHTS.md` (lab-03 demo): General Reviewer on one PR took **13 s – 4.5 min**. So `run_agent_on_pr` will sometimes cross the 2-min backgrounding threshold, especially with `all: true`. Measure it more broadly.
- What the model receives when Claude Code backgrounds a call (placeholder, task id?), and whether other target clients reset their request timeout on progress notifications.
- Whether the SSE stream `GET /runs/:id/events` is reliable enough to wait on. Its buffer is in memory and lost on server restart, so `GET /pulls/:id/runs` polling stays the fallback.
- Whether to hide `get_blast_radius` until it is implemented. A stub still costs one tool name per session (a few tokens) and can mislead the agent.

## Sources
- MCP spec 2026-07-28: [changelog](https://modelcontextprotocol.io/specification/2026-07-28/changelog) · [Tools](https://modelcontextprotocol.io/specification/latest/server/tools)
- Claude Code: [Connect to tools via MCP](https://code.claude.com/docs/en/mcp) (tool search, output limits, timeouts), fetched 2026-11-30
- Anthropic: [Writing effective tools for agents](https://www.anthropic.com/engineering/writing-tools-for-agents) · [Code execution with MCP](https://www.anthropic.com/engineering/code-execution-with-mcp)
- TS SDK: [repo](https://github.com/modelcontextprotocol/typescript-sdk) · [v1→v2 upgrade](https://ts.sdk.modelcontextprotocol.io/v2/migration/upgrade-to-v2.md) · [schema libraries](https://ts.sdk.modelcontextprotocol.io/v2/advanced/schema-libraries.md) · npm `@modelcontextprotocol/sdk` 1.32.2 / `@modelcontextprotocol/server` 2.4.0 (queried 2026-11-30)
- Repo evidence: `server/src/modules/{agents,reviews,pulls,repos,conventions,repo-intel}/http/routes.ts`, `server/src/vendor/shared/contracts/{knowledge,review-api,findings,trace,brief,platform}.ts`, `server/src/platform/{local-only,errors}.ts`, `server/src/modules/repo-intel/{types,blast}.ts`

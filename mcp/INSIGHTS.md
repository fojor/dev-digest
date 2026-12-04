# INSIGHTS — non-obvious lessons: package mcp

Append-only log: entries are only ADDED to the end of a section via `node .claude/skills/engineering-insights/scripts/insights.mjs append`; existing ones are never edited or deleted (the guard hook blocks Write/Edit that change text).
Format: `- YYYY-MM-DD · <area> · <fact/symptom> → ALWAYS/NEVER <action>, because <reason> · <evidence: path + symbol / command / error text>` (trailing `[?]` = hypothesis, not yet confirmed).
Selection rules, review and promotion to CLAUDE.md — skill `engineering-insights`. This is a draft under human review, not the truth.

## What Works

- 2026-12-01 · verifying an mcp/ change live · the devdigest server connected to the current Claude Code session keeps running the code it started with (tsx, no reload), so calling its tools after an edit silently tests the OLD handler → spawn a fresh server from the current sources with an SDK Client + StdioClientTransport (command node_modules/.bin/tsx, args --tsconfig tsconfig.json src/index.ts, cwd mcp/) in a scratch .mjs that imports the SDK by absolute path from mcp/node_modules, because only that exercises the edited code against the real API without restarting the session · get_findings agent_id fix, scratchpad check-agent-id.mjs

## What Doesn't Work

## Codebase Patterns

- 2026-12-01 · optional id filters in read tools (get_findings agent_id) · a filter that matches nothing returned the generic 'no review yet' hint, so a typo or an agent NAME looked like missing data and nudged the model toward a paid run_agent_on_pr → when an optional id filter yields an empty result, check the id against its source (GET /agents) on that empty path only and return the same 'not found. Next: call list_agents' error as the write tool, because validating up front costs an extra call on every normal read and would hide a disabled agent's past runs · src/tools/get-findings.ts, test/tools/get-findings.test.ts

## Tool & Library Notes

- 2026-11-30 · MCP SDK 1.32 · a tool call whose arguments fail the zod inputSchema comes back as a normal result with isError: true ("Invalid arguments"), not a JSON-RPC -32602 error → do not loosen schemas with z.coerce just to get an actionable message; the model already sees the error · mcp/test/sdk-contract.test.ts
- 2026-11-30 · tsx --tsconfig · tsx applies the mcp tsconfig "zod" path mapping to imported files outside mcp/ too (server/src/vendor/shared), so there is a single zod instance at runtime → rely on the mapping, do not install or import server/node_modules/zod from mcp · checked Agent instanceof z.ZodType from repo root and mcp/

## Recurring Errors & Fixes

- 2026-11-30 · tsconfig paths · mapping both "zod" and "zod/*" (as reviewer-core does) makes every McpServer.registerTool call fail typecheck with TS2589 "Type instantiation is excessively deep", because the SDK then sees two copies of the zod types → NEVER add a "zod/*" path in mcp/tsconfig.json, map only bare "zod" · mcp/tsconfig.json, npm run typecheck
- 2026-12-01 · probing the stdio server from a shell · capturing its stdout into a variable and re-printing it with echo in zsh (the default shell here) expands the escaped \n inside the instructions string, so one valid JSON-RPC line splits into 7 'non-JSON' lines and looks like stdout pollution that would break the protocol → redirect stdout straight to a file (> out) or use printf '%s', never zsh echo, before concluding the server writes junk to stdout, because the server's own output is clean (1 line, 0 non-JSON) · standalone-launch check of npm run start / .mcp.json command

## Session Notes

## Open Questions

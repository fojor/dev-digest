# DevDigest — local AI review of pull requests (starter; M1–M8 roadmap in README.md)

## Stack
Node ≥22 · pnpm ≥10 · TypeScript 5.x · Zod 3.25 (not v4) · vitest 2 · Postgres 16 + pgvector (Docker) · GitHub Actions (7 workflows; PRs go through the required `pr-self-review.yml` gate)

## Map
- client/        — Next.js 15 UI :3000              → client/CLAUDE.md
- server/        — Fastify 5 API :3001 + DB + jobs  → server/CLAUDE.md
- reviewer-core/ — pure review engine (no DB/FS)    → reviewer-core/CLAUDE.md
- mcp/           — devdigest MCP server (stdio, npm) → mcp/CLAUDE.md
- e2e/           — deterministic browser flows      → e2e/CLAUDE.md
- docs/          — cross-cutting docs (onboarding, agent prompts); docs/features/<slug>/spec.md — one spec (requirements) per feature, written by spec-creator; docs/features/<slug>/plan.md — its implementation plan (implementation-planner writes it, doc-writer turns it into the implementation record; docs/features/<slug>/run.md and retro.md — /run-plan's run log and /workflow-retro's retrospective; docs/features/retros.md — the trend log, one row per multi-agent run; repo tooling changes get a plan.md with no spec.md)
- scripts/       — dev.sh (whole stack), e2e.sh (hermetic e2e)
- INSIGHTS.md    — cross-package lessons; each package has its own INSIGHTS.md (skill engineering-insights)
- .claude/       — skills (vendored + our own: engineering-insights, onion-architecture, frontend-ui-architecture, pr-self-review, demo-video, spec-writing, run-plan, workflow-retro), settings.json with the insights hooks and the PR gate hook
- .claude/agents/ — subagents: researcher (read-only facts), spec-creator (requirements in EARS → docs/features/<slug>/spec.md only; asks the user about gaps, corner cases and UX), implementation-planner (writes only plan.md: plans from an `approved` spec — no requirements clarification, gaps go back to spec-creator; recommends, asks multi- vs single-agent; every step cites the AC IDs it implements → docs/features/<slug>/plan.md; never touches the spec), implementer (executes a `ready` plan, whole or one work stream), test-writer (test files only: reproduce / gap-fill), plan-verifier and architecture-reviewer (read-only reviews of the result, may run checks), doc-writer (Markdown docs only); hooks in .claude/agents/hooks/ — map and permissions in .claude/agents/README.md

Working in a subproject → read its CLAUDE.md first (auto-loading is unreliable in the VS Code extension).

## Commands
- Whole stack from scratch: `./scripts/dev.sh` (`--no-client`, `--db-only`, `--no-seed`)
- Tests/typecheck — from the package folder, see its CLAUDE.md

## Cross-package conventions
- All documentation is written in English: CLAUDE.md, README, docs/, specs, INSIGHTS entries, code comments. When you edit an existing non-English doc, write your additions in English.
- There is NO monorepo workspace: each package has its own package.json and lockfile.
  pnpm — client/, server/; npm — reviewer-core/, e2e/, mcp/. Don't mix them.
- Code is shared between packages via tsconfig path aliases; server imports the sources of ../reviewer-core/src
- Zod contracts are copied twice: server/src/vendor/shared (source of truth) and client/src/vendor/shared; they must stay byte-identical —
  `scripts/check-contracts.sh` enforces it in CI (client workflow), and also that a contract file the client imports
  as a value imports nothing but zod (`scripts/check-contract-runtime-imports.mjs`).
  Changing a contract → update both copies. reviewer-core reads the copy in server/.
- A change in reviewer-core/** triggers CI server-unit — also check the server typecheck
- .claude/skills/* — vendored skills for the assistant, not product code; the exceptions are our own engineering-insights (its hooks are in .claude/settings.json), onion-architecture (backend layering rules for server/ + reviewer-core), frontend-ui-architecture (code organization rules for client/), pr-self-review (pre-PR review + PR gate hook; a new skill must be added to its skill-map.json), demo-video (scenario → recorded .mp4 in git-ignored demo/), spec-writing (EARS, requirement quality, UX/a11y and the WHAT/HOW boundary for spec-creator) run-plan (`/run-plan <slug>`: runs a ready plan through implementer → architecture-reviewer fix rounds → plan-verifier) and workflow-retro (`/workflow-retro [<slug>]`: measures a finished multi-agent run from the session transcripts and its escapes, then proposes ready-to-apply changes to agents, hooks and skills → retro.md, applied on the user's pick, trend in docs/features/retros.md)

## Do not touch
- `docker compose down -v` — destroys the devdigest_pgdata volume with all imported repos
- ~/.devdigest/secrets.json — secrets never go into the DB, git or logs

## Read when
- Before changing architecture or a cross-package flow → read README.md ("Architecture")
- Before your first task in this repo → read docs/ONBOARDING.md
- Before adding or changing an API route → read server/README.md ("API map")
- Before writing or running tests, or touching CI → read TESTING.md
- Before editing a reviewer agent prompt → read docs/agent-prompts/README.md
- Before opening a PR (`gh pr create`, /ship) or pushing to a branch with an open PR → skill `pr-self-review` (`/pr-self-review`); the pr-gate hook refuses without a PASS verdict for the exact current diff
- Before editing a package → read its INSIGHTS.md (the hook injects it automatically); found something non-obvious → skill engineering-insights, writing only via insights.mjs append

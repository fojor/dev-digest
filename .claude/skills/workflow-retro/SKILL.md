---
name: workflow-retro
description: Retrospective of a finished multi-agent run (SDD — spec-creator → implementation-planner → /run-plan with implementer, architecture-reviewer, plan-verifier, doc-writer — or any session that started subagents). A script reads the Claude Code transcripts (main session + subagents/*.jsonl) and measures tokens per agent and per role, number of agents, launch order and parallelism, context growth, tool errors by kind, turn-limit stops, re-launches, human interventions, files and commands duplicated across agents; then you read the agents' briefs and reports and write what was hard, what was easy, what was duplicated, what the agents missed, and concrete recommendations for agent prompts, skills, hooks and the plan template → docs/features/<slug>/retro.md. Read-only on code; never changes an agent or skill itself.
when_to_use: After /run-plan or any multi-agent workflow finished. Triggers - "/workflow-retro", "retro of the run", "how did the workflow go", "how many tokens did the agents spend", "analyse the agents' run", "ретро воркфлоу", "як пройшов запуск агентів", "скільки токенів витратили агенти", "проаналізуй роботу агентів".
argument-hint: "[<slug>] [--session <id> ...] [--since <ISO>] [--until <ISO>]"
---

# workflow-retro

Two halves, in this order: **measure** with the script (deterministic, cheap), then **judge** from the
digest and the agents' own reports (your work). Never read raw transcripts end to end — they are tens of
MB; the script already extracted what matters.

Script: `C=.claude/skills/workflow-retro/scripts/collect.mjs` → `node $C --help`. Run from the repo root.

## 1. Scope

- `<slug>` given → the retro goes to `docs/features/<slug>/retro.md`; also read `docs/features/<slug>/run.md`
  and the head of `plan.md` (Status, §6 Execution mode) — the plan is the "expected", the transcripts the "actual".
- Which transcripts:
  - default — the current session (the script cuts it at this `/workflow-retro` call);
  - `--session <id>` (repeatable, prefix ok) — the run happened in other sessions;
  - `--slug <slug>` (script option) — every session that mentions `docs/features/<slug>/` (spec, plan and run
    in different sessions). Coarse: those sessions may also hold unrelated work.
- The session mixes other work (spec chat before, demo / PR polish after) → pass `--since` / `--until`
  (local ISO time) so totals describe the run only. The digest's "↳ main while agents ran" row is the
  orchestrator cost inside the agent window either way.
- No slug and no run.md → ask the user once which feature it was (or write the retro to the scratchpad).

## 2. Measure

```bash
node $C [<session> ...] [--slug <slug>] [--since …] [--until …] --out <scratchpad>/retro-<slug>
```

Read **only** `<out>/digest.md`. It has: totals; token split by role (and the orchestrator inside the agent
window); agents in launch order (model, parent, duration, turns, first→peak context, input processed,
output, errors, parallel-with, brief/report size, flags: TURN LIMIT, attempt N, skills loaded); a mermaid
gantt; tools per transcript; tool errors by kind; human interventions during and after the run; files and
commands duplicated across agents; paths of every brief and report. `data.json` has the same, unrounded,
for numbers you need to recompute.

Metric definitions (put them in the retro as-is, don't reinvent):
- **Input processed** = input + cache writes + cache reads over every API call — the cost driver
  (turns × context). Cache reads are cheap per token but dominate the volume; quote both.
- **Ctx first→peak** — context at the first and the largest call. A peak > ~150K or a 10× growth means the
  agent should have been split or briefed tighter (root INSIGHTS 2026-12-04).
- **hook-denied** errors are wasted turns: the agent tried a command its hook forbids.

## 3. Read the agents' own words (budgeted)

1. Every **report** — but by section, not whole: `grep -n '^#' <report>` first, then read only the
   sections named like Status / Verdict / Deviations / Not verified / Blocked / Handoff / Open questions /
   Risks / Findings. A report > 20K chars is itself a finding (the orchestrator pays for it on every turn after).
2. **Briefs** only of flagged agents (TURN LIMIT, attempt > 1, errors ≥ 3, peak ≥ 150K, or an agent the user
   intervened about): was the brief missing a path, a constraint, the allowlist, the stop condition?
3. A specific error needs context → `grep -n '<distinctive text>' <transcript>.jsonl | cut -c1-400` on that one
   agent file (`~/.claude/projects/<project>/<session>/subagents/agent-<id>.jsonl`). Never `cat` a transcript.
4. run.md (rounds, waived findings) and the plan's §6 streams, if the run was /run-plan.

## 4. Judge — lenses

For **each agent** (one short paragraph each, evidence in brackets):
- **Hard** — turn limit, errors by kind, fix rounds / re-launches, context blow-up, files re-read ≥ 3 times,
  a report with BLOCKED / PARTIAL / many "Not verified", user messages that corrected it.
- **Easy** — finished in few turns with no errors, PASS on the first round, small context.
- **Duplicated** — files several agents read (→ belongs in the brief, the plan or a skill reference); checks
  run by several agents (separate *intended* re-runs — plan-verifier must re-run checks, never trust a
  report — from waste); report text that restates the plan; skills loaded but not used by the step.
- **Missed** — PARTIAL / NOT MET items, architecture findings that needed fixes, "Not verified" items, and
  **what the user fixed after the last agent finished** (the "after" interventions): each one is a gap in a
  spec, a plan step, a prompt or a check.

For **the workflow as a whole**:
- Order and parallelism: actual launch order vs plan §6; streams that could run in parallel but ran
  serially; idle gaps between agents (waiting for the human); orchestrator share of tokens.
- Cost concentration: which 1–2 agents hold most of the input processed and why (turns × context).
- Human-in-the-loop: how many interventions, at which stage, which were decisions (expected) vs
  corrections (a gap).

## 5. Recommendations

Each recommendation: **target file** (`.claude/agents/<agent>.md`, `.claude/agents/hooks/…`, a skill,
the plan / spec template, `/run-plan` itself) · **change** in one sentence · **evidence** (agent #, metric,
error or quote) · **expected effect** (turns, tokens, a missed item caught). Priority: high = repeated or
costly; low = cosmetic. At most ~8; no generic advice ("write better prompts").

Typical patterns and their usual fix:

| Signal | Usual recommendation |
|--------|----------------------|
| hook-denied ≥ 2 | put the allowlist (or "use Read/Grep, no redirects/loops") into the agent prompt |
| TURN LIMIT | raise maxTurns for that agent or split its scope (per stream / per package); brief must name the stop condition |
| peak context ≥ 150K, many skills loaded | load only the skills the step names; one agent per stream; fresh agent for fixes |
| same files read by 3+ agents | plan cites the exact files/lines; or a short context digest in the brief |
| report ≥ 20K chars | cap the report format: verdict + table + open items, details in a file |
| user fixes after the run (UI, live stack) | add an AC / a plan step / a live-stack or demo check stage |
| re-launched agents with the same task | find why the first attempt was discarded; fix the brief or the gate |

## 6. Write `docs/features/<slug>/retro.md`

```markdown
# <Feature> — workflow retro

Run: <date> · Sessions: <ids> · Branch: <branch> · Mode: single | multi-agent · Window: <from → to>

## Summary
<3–5 sentences: verdict of the run, cost, the biggest problem, the top recommendation.>

## Metrics
<Totals table + token split by role, copied from the digest; metric definitions in one line each.>

## Order and timeline
<the mermaid gantt from the digest + 1–3 sentences on order, parallelism, idle gaps.>

## Agents
### #1 <type> — <task>
Hard: … · Easy: … · Duplicated: … · Missed: … (evidence in brackets)

## Duplication
## What the agents missed
## Human interventions
## Recommendations
| # | Priority | Target | Change | Evidence | Expected effect |

## Insight candidates
<passed the engineering-insights quality gate, or "none">
```

Write it in English (repo rule); quote user messages briefly in their language if needed.

## 7. Finish

- Insight candidates → offer to record them with the engineering-insights skill (quality gate applies;
  most retros give 0–2). Do not append without the user's yes.
- **Do not edit agents, skills, hooks or plans** from a retro: list the recommendations and ask which to
  apply (AskUserQuestion, multiSelect). Applying them is a separate task.
- Last message (in the user's language): totals in one line, the top 3 findings, the top 3
  recommendations, the retro path. Nothing is committed.

## Limits

- Tokens are what the API reported; no $ cost (price per model changes) — give token volumes per model.
- File paths read after `cd` in a Bash command are shown relative to that folder (not resolved).
- Agents started by a Workflow script or in another project folder are seen only if their transcripts
  are under this project's `subagents/` folder.

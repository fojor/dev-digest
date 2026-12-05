# Workflow retros — trend

One row per multi-agent run, written by `/workflow-retro` (`.claude/skills/workflow-retro/scripts/trend.mjs`). Re-running the retro of a run
replaces its rows. Columns: **Prompts** = last commit to `.claude/agents|skills` before the run; **Tokens/AC** = all input processed ÷ ACs in the spec;
**Agent tok/line** = agents' input ÷ lines they wrote; **Fix share** = tokens of fix / re-verify agents; **After-run share** = orchestrator tokens after the
last agent (rework); **Escapes** = defects found after the run in agent-written files (`n?` = raw candidates, not judged); **Applied proposals** = retro
proposals applied after this run (their effect shows in the next rows).

## Runs

| Run | Date | Feature | Branch | Prompts | Agents | Turns | Input processed | Tokens/AC | Agent tok/line | Fix agents | Fix share | After-run share | First pass | Verdict | Escapes | Hook denials | Wall | Applied proposals |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-05·pr-brief·a4618761 | 2026-12-05 | pr-brief | lab-05 | bc51049 | 24 | 491 | 57.56M | 1.40M | 5.2K | 10 | 8% | 2% | no | INCOMPLETE→PASS | 0 | 4 | 4h12m | P1,P2,P3,P4,P5,P6,P7,P8 |

## Roles by run

| Run | Role | Model | Prompt rev | Agents | Turns | Input processed | Easy | Hard | Hard (size) | Turn limits |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2026-12-05·pr-brief·a4618761 | architecture-reviewer | sonnet-5-5 | 9b4dc3b | 3 | 24 | 1.04M | 3 | 0 | 0 | 0 |
| 2026-12-05·pr-brief·a4618761 | implementation-planner | opus-5-5 | 9b4dc3b | 2 | 48 | 6.06M | 1 | 0 | 1 | 0 |
| 2026-12-05·pr-brief·a4618761 | implementer | sonnet-5-5 | bc51049 | 13 | 165 | 14.86M | 11 | 0 | 1 | 0 |
| 2026-12-05·pr-brief·a4618761 | plan-verifier | opus-5-5 | 9b4dc3b | 4 | 93 | 9.42M | 2 | 0 | 0 | 0 |
| 2026-12-05·pr-brief·a4618761 | spec-creator | opus-5-5 | 9b4dc3b | 2 | 29 | 2.05M | 1 | 0 | 0 | 0 |

## Aggregates

Regenerated on every run — do not edit by hand.

- First-pass rate: 0/1 runs (last 5: 0/1).
- Median tokens per AC: 1.40M (last 5: 1.40M).
- Median fix share: 8% · median after-run share: 2%.
- Escapes (judged, in agent files): 0.

### Model fit by role (all runs)

Sequence: E easy · n normal · H hard by quality (re-launch, ≥ 3 errors) · S hard by size only (turn limit, ≥ 90% turns, peak ≥ 180K). Signal: opus role easy in its last 3 → try sonnet; sonnet role H in half of its last 4 → opus or a better prompt; S in half, or 2+ turn limits → narrow the scope / more turns. proposals.mjs acts on this.

| Role | Model | Agents | Easy | Hard | Turn limits | Last 4 (newest last) | Signal |
| --- | --- | --- | --- | --- | --- | --- | --- |
| architecture-reviewer | sonnet-5-5 | 3 | 3 | 0 | 0 | E E E | keep |
| implementation-planner | opus-5-5 | 2 | 1 | 1 | 0 | E S | narrow scope / more turns |
| implementer | sonnet-5-5 | 13 | 11 | 1 | 0 | E E S n | keep |
| plan-verifier | opus-5-5 | 4 | 2 | 0 | 0 | E E n n | keep |
| spec-creator | opus-5-5 | 2 | 1 | 0 | 0 | E n | not enough runs |

### Prompt versions by role (A/B)

Compare rows of the same role: a new prompt rev should lower turns or input per agent, or the hard count, without more escapes.

| Role | Prompt rev | Runs | Agents | Turns / agent | Input / agent | Hard |
| --- | --- | --- | --- | --- | --- | --- |
| architecture-reviewer | 9b4dc3b | 1 | 3 | 8 | 346.7K | 0 |
| implementation-planner | 9b4dc3b | 1 | 2 | 24 | 3.03M | 0 |
| implementer | bc51049 | 1 | 13 | 13 | 1.14M | 0 |
| plan-verifier | 9b4dc3b | 1 | 4 | 23 | 2.35M | 0 |
| spec-creator | 9b4dc3b | 1 | 2 | 15 | 1.02M | 0 |

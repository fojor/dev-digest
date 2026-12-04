# Onboarding Generator — implementation run

Plan: docs/features/onboarding-generator/plan.md · Spec: docs/features/onboarding-generator/spec.md · Branch: lab-05 (10 commits over main at start) · Mode: multi-agent · Started: 2026-12-04
Design: docs/features/onboarding-generator/design/1.webp, 2.webp (copied from the session images the spec cites; Share link is a Non-goal)

## Stages
| Stage | Status | Rounds | Result |
|-------|--------|--------|--------|
| implement | done | 1 | W1 DONE · W2 DONE · W3 DONE |
| join | done | 1/2 | all gates pass (contracts; server typecheck, 521 unit, eslint, 85 IT; client typecheck, 364 tests, eslint) · live generation on fojor/dev-digest OK (4/4 sections, ~20 s) · design: 4 differences (D1–D4) → fixed r1 (client re-run: typecheck, 371 tests, eslint, contracts pass; browser re-check OK); kept per spec: no Share link (OQ2), source file under commands (AC12), Open in reading path (AC15) |
| review | done | 1/3 | PASS · CRITICAL 0 · WARNING 0 · SUGGESTION 0 (gates: architecture test, depcruise, eslint server+client, contracts) |
| verify | done | 2/2 | r1 FAIL (AC26) → W2 fix r1 → re-verify INCOMPLETE: all 25 ACs MET; open: S14.tests PARTIAL (test gap), S15.change PARTIAL (deviation), C6 (PR note). NFR4 and NFR7 checked by the main session in the browser: MET |
| docs | skipped | | --docs not given |

## Streams
| Stream | Status | Deviations | Not verified | Handoff → Tests |
|--------|--------|------------|--------------|-----------------|
| W1 (S1) | DONE | old Onboarding/OnboardingSection/OnboardingLink removed from knowledge.ts (test-only users); contracts test case replaced | client typecheck not run (copies byte-identical) | OnboardingTour: no reject-case tests beyond unknown readiness |
| W3 (S10–S15) | DONE | no user-event (fireEvent); no-key notice via 2 keys + next/link; header action only with a tour; old onboarding.json keys removed | full client test/eslint (join); mermaid render, focus rings, 2 s load (browser) | keyboard Enter/Space not simulated (NFR7); IO-undefined fallback; clipboard rejection (useCopyFeedback no .catch) |
| W2 (S2–S9) | DONE | RepoFacts without filesIndexed (count from index snapshot); sensitive paths filtered from ranked list/chains too; extra OnboardingService.settled(), repo parse-error logger, facts helpers; Zod response schemas on routes; prompt without {{vars}} | migration not applied to dev DB | no end-to-end test of registerIndexJobHandlers + indexEvents; migration contents untested |
| W3 fix r1 (D1–D4) | DONE | D4 grounding client-side (listed item paths/dirs); mermaid colours as hex (#4f8cff code, #34c759 external dashed) | — | no D1 layout test |
| W2 fix r1 (AC26) | DONE | touched repo-intel/indexing.ts and _shared/domain/index-events.ts (optional jobId) | — | — |

## Findings
| ID | Round | Severity | Rule · location | Decision | Fixed in round |
|----|-------|----------|-----------------|----------|----------------|

## Verification
Re-verify r1 (2026-12-04): **INCOMPLETE**, with no NOT MET items. AC 25/25 MET (AC26 fixed in W2 fix r1).
- NFR4 MET (main session, browser): complete saved tour at 827 ms after navigation (dev build).
- NFR7 MET (main session, browser): Tab order On this page → Regenerate → card header; 2px blue focus outline; Enter and Space toggle aria-expanded.
- S14.tests PARTIAL: no automated keyboard test (client has no user-event). Owner: test-writer (on hold).
- S15.change PARTIAL: header action only with a saved tour; with no tour, the empty panel carries Generate. Listed deviation, to be accepted by the user or amended in the plan.
- C6 NOT VERIFIED: the PR body must note the vendored client/src/vendor/ui/nav.ts change.
- Optional live check after the fix: AC26 on a newly added repo (dev stack).

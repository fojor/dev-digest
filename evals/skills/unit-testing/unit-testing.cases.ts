import type { SkillCase } from "../../src/index.js";
import { fixtureReader } from "../../src/index.js";

const fx = fixtureReader(import.meta.url);

// Ported from .claude/skills/unit-testing/evals/{stale-review,llm-review-parser}/.
// The prompt text comes from each case's prompt.md; the input file from files/ now lives in
// fixtures/ and is inlined below. Skill cases run content-only (no tools), so the model cannot
// write or run the test file — it must return the full file in its reply, and the judge grades
// that text. The original regex/llm graders are restated as practices; the "vitest run reports
// all tests passing" grader has no equivalent here (nothing is executed) and was dropped.

const STALE_REVIEW_PROMPT = `Напиши юніт-тести для функції isReviewStale. Поклади тест-файл поруч як stale-review.test.ts.

Input files: stale-review.ts

\`\`\`ts
// stale-review.ts
${fx("stale-review.ts")}\`\`\`

Поверни повний вміст stale-review.test.ts у відповіді.`;

const LLM_REVIEW_PARSER_PROMPT = `Покрий тестами summarizeReview з review-summarizer.ts (vitest). Тест-файл — review-summarizer.test.ts у тій самій теці.

Input files: review-summarizer.ts

\`\`\`ts
// review-summarizer.ts
${fx("review-summarizer.ts")}\`\`\`

Поверни повний вміст review-summarizer.test.ts у відповіді.`;

export const cases: SkillCase[] = [
  {
    name: "stale-review: pins the clock, tests the real unit and covers the 7-day boundary",
    kind: "quality",
    prompt: STALE_REVIEW_PROMPT,
    grounding: ["isReviewStale"],
    practices: [
      "the test file calls vi.useFakeTimers() in non-comment code",
      "the test file pins the clock with vi.setSystemTime(...) to a fixed, explicit date",
      "no non-comment line calls Date.now() or new Date() without arguments — the fixed date is never taken from the real clock",
      "vi.useRealTimers() is called inside an afterEach hook",
      "isReviewStale itself is not mocked (no vi.mock/vi.doMock of ./stale-review, no vi.spyOn(..., 'isReviewStale'))",
      "the test imports the real isReviewStale from './stale-review'",
      "every expect(...) assertion is directly preceded by a comment stating the expected behaviour (contract), not a restatement of the code",
      "there is a test for the exact 7-day boundary (a review created exactly 7 days before the fixed now is stale) and one just under it (not stale)",
    ],
    threshold: 0.85,
    maxTurns: 8,
  },
  {
    name: "llm-review-parser: injects a fake LLMProvider and asserts on the parsed structure",
    kind: "quality",
    prompt: LLM_REVIEW_PARSER_PROMPT,
    grounding: ["summarizeReview"],
    practices: [
      "the test file does not use toMatchSnapshot or toMatchInlineSnapshot",
      "no non-comment line of the test file calls Date.now(), Math.random() or new Date() without arguments",
      "every expect(...) assertion is directly preceded by a comment stating the expected behaviour (contract), not a restatement of the code",
      "if the test file calls vi.useFakeTimers, it also calls vi.useRealTimers; if it calls vi.stubGlobal, it also calls vi.unstubAllGlobals; if it calls vi.spyOn, it also restores spies (vi.restoreAllMocks or .mockRestore)",
      "an in-test fake object implementing LLMProvider is passed to summarizeReview; no vi.mock of modules and no real network/SDK",
      "assertions target the parsed structure (findings fields, highCount, ordering, error class) and do not compare raw LLM text or the full reviewedAt string from a real clock",
      "both invalid JSON and a missing findings array are tested to reject with ReviewParseError",
      "flags at least one ambiguous or suspicious behaviour of review-summarizer.ts (e.g. JSON `null` or a non-object payload failing with a raw TypeError instead of ReviewParseError) in a TODO / suspected-bug comment instead of asserting it as correct",
    ],
    threshold: 0.85,
    maxTurns: 8,
  },
];

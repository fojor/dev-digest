---
name: unit-testing
description: "Rules for writing hermetic DevDigest unit tests — plain *.test.ts / *.test.tsx files in server/, reviewer-core/ and client/ (NOT *.it.test.ts integration tests). Covers: fixed clock via vi.useFakeTimers + deterministic ids, cleanup after every test, mocking only I/O boundaries, LLM via FakeLlmProvider, no snapshots of dynamic output, and a behavioural-contract comment before every assertion. TRIGGER when: writing, extending or reviewing a unit test, \"add tests\", \"cover with tests\", flaky test, vi.mock, fake timers, snapshot, FakeLlmProvider. Related skills to load on demand: react-testing-library (client component/hook tests), typescript-expert (test typing), zod (asserting on schemas/parsed output), fastify-best-practices (route tests via app.inject), drizzle-orm-patterns (repository seams), onion-architecture (which layer to test and which seam to fake), security (auth/input-validation cases), engineering-insights (record non-obvious test findings)."
---

# Unit Testing (hermetic `*.test.ts`)

Rules for **hermetic unit tests** in `server/`, `reviewer-core/` and `client/`: every file named
`*.test.ts` / `*.test.tsx` that is **not** `*.it.test.ts`. Integration tests (real Postgres via
testcontainers) are out of scope for this skill.

Hermetic means: no Docker, no network, no real clock, no randomness, no state leaking between tests.

## 1. Fixed clock and deterministic data

- Any time-dependent code runs under `vi.useFakeTimers()` with a fixed date set via
  `vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))`.
- Never call `Date.now()`, `new Date()` or `Math.random()` directly in a test body.
- Use seeded / fixed ids from test fixtures instead of `Math.random()` or `crypto.randomUUID()`.

```ts
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});
```

## 2. Clean up after every test

- Every opened resource — fake timer, mock, spy, stubbed global, rendered component — has a matching
  `afterEach` / `afterAll` cleanup.
- Typical `afterEach`: `vi.useRealTimers()`, `vi.restoreAllMocks()`, `vi.unstubAllGlobals()`
  (and RTL `cleanup()` if the setup does not do it automatically).
- No test may depend on state left by another test; each test must pass when run alone.

## 3. Mock only I/O boundaries

- Prefer real objects. Replace only I/O seams: DB connections / repositories, network calls (`fetch`,
  GitHub client, TanStack Query fetchers, SSE `useRunEvents`), clocks, browser APIs, unimplemented
  adapters.
- Never mock the unit under test itself, and never mock its pure in-process collaborators.
- Inject fakes through the existing DI seams (constructor / factory arguments, the container) rather
  than `vi.mock`-ing internal modules.

## 4. LLM through a fake provider

- In `reviewer-core/` (and anything that calls an LLM) inject a `FakeLlmProvider` (or an equivalent
  test double) at the `LLMProvider` interface. Never hit a real model.
- Assert on the **parsed structure** of the output — fields, types, counts — never on raw text or
  exact LLM-generated strings.
- Prompt quality belongs in the eval harness, not in vitest.

## 5. No snapshots of dynamic output

- Do not use `toMatchSnapshot()` / `toMatchInlineSnapshot()` for output containing LLM text,
  timestamps or generated ids.
- Use `toMatchObject()` with `expect.any(String)` / `expect.any(Number)` for the dynamic fields.

```ts
// a parsed review must contain one finding with a severity and a line number
expect(result).toMatchObject({
  findings: [{ severity: 'high', line: expect.any(Number), message: expect.any(String) }],
});
```

## 6. Expected-behaviour comment before every assertion

- Before each `expect`, write a one-line comment stating the behavioural contract being checked, e.g.
  `// creating two users with the same email must fail`.
- If the contract is unclear, do not assert current behaviour — write
  `// TODO: contract unclear — skipping assertion` instead.
- This guards against tautological tests that merely restate whatever the code does today.

## Checklist

- [ ] File is `*.test.ts(x)`, not `*.it.test.ts`
- [ ] Fake timers + fixed system time for anything time-dependent; fixed ids
- [ ] `afterEach` restores timers, mocks and globals
- [ ] Only I/O boundaries are faked; unit under test is real
- [ ] LLM calls go through `FakeLlmProvider`; assertions on parsed structure
- [ ] No snapshots of dynamic output
- [ ] Every `expect` is preceded by a behavioural-contract comment
